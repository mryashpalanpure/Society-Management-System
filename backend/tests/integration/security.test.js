const express = require('express');
const request = require('supertest');
const { api, auth, makeSociety, makeMember, makeCollection, PNG } = require('../helpers/factories');
const { createLimiter } = require('../../src/middlewares/rateLimit');

describe('platform basics', () => {
  it('health check and security headers', async () => {
    const res = await api().get('/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('up');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toBeDefined();
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('serves Swagger UI', async () => {
    const res = await api().get('/api/docs/');
    expect(res.status).toBe(200);
    expect(res.text).toMatch(/swagger/i);
  });

  it('unknown routes use the standard error envelope', async () => {
    const res = await api().get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: { code: 'ROUTE_NOT_FOUND', message: 'Route GET /api/v1/nope not found' },
    });
  });

  it('malformed JSON -> 400, oversized body -> 413', async () => {
    const bad = await api()
      .post('/api/v1/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"login": ');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_JSON');
    const big = await api()
      .post('/api/v1/auth/login')
      .send({ login: 'x'.repeat(200 * 1024), password: 'y' });
    expect(big.status).toBe(413);
    expect(big.body.error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});

describe('CORS', () => {
  it('allows the configured origin and blocks others', async () => {
    const ok = await api().get('/health').set('Origin', 'http://localhost:5173');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    const blocked = await api().get('/health').set('Origin', 'https://evil.example');
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('CORS_BLOCKED');
  });
});

describe('NoSQL injection', () => {
  it('operator objects in login are rejected', async () => {
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ login: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });

  it('$-prefixed keys are stripped before they reach validators or queries', async () => {
    const s = await makeSociety();
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ login: s.secretary.email, password: PASSWORD_PLACEHOLDER, $where: 'sleep(1000)' });
    expect(res.status).toBe(200); // the injected key was dropped; the legitimate credentials still work
  });

  it('operators in query strings cannot widen a listing', async () => {
    const s = await makeSociety();
    await makeMember(s, { status: 'PENDING' });
    const res = await api().get('/api/v1/members?status[$ne]=PENDING').set(auth(s.token));
    expect(res.status).toBe(400); // stripped -> not a valid enum
    const res2 = await api().get('/api/v1/members?buildingId[$gt]=').set(auth(s.token));
    expect(res2.status).toBe(400);
  });

  it('regex search input is treated literally', async () => {
    const s = await makeSociety();
    await makeMember(s);
    const res = await api()
      .get('/api/v1/members?q=' + encodeURIComponent('(a+)+$'))
      .set(auth(s.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });
});

describe('input hardening', () => {
  it('mass-assignment: role, status and societyId in a resident registration are ignored', async () => {
    const s = await makeSociety();
    const { residentPayload } = require('../helpers/factories');
    const res = await api()
      .post('/api/v1/auth/register')
      .send({ ...residentPayload(s), role: 'SECRETARY', status: 'SUSPENDED', approvedBy: 'x' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ role: 'MEMBER', status: 'ACTIVE' });
    expect(res.body.data.approvedBy).toBeUndefined();
  });

  it('a member cannot change role through profile update', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const res = await api()
      .patch('/api/v1/members/me')
      .set(auth(m.token))
      .send({ mobile: '9999999999', role: 'SECRETARY', status: 'ACTIVE' });
    expect(res.body.data.role).toBe('MEMBER');
  });

  it('upload checks: wrong type, spoofed content, size, field name', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    await makeCollection(s);
    const p = (await api().get('/api/v1/payments/mine').set(auth(m.token))).body.data[0];
    const send = (buffer, type, name = 'x') =>
      api()
        .post(`/api/v1/payments/${p._id}/submit`)
        .set(auth(m.token))
        .field('utr', 'SECUTR123456')
        .attach(name, buffer, { filename: 'f.bin', contentType: type });

    expect(
      (await send(Buffer.from('#!/bin/sh\nrm -rf /'), 'text/x-sh', 'screenshot')).body.error.code,
    ).toBe('INVALID_FILE_TYPE');
    expect(
      (await send(Buffer.from('GIF89a......padding'), 'image/png', 'screenshot')).body.error.code,
    ).toBe('INVALID_FILE_CONTENT');
    expect((await send(PNG, 'image/jpeg', 'screenshot')).body.error.code).toBe(
      'INVALID_FILE_CONTENT',
    ); // png bytes, jpeg label
    const wrongField = await send(PNG, 'image/png', 'avatar');
    expect(wrongField.status).toBe(400);
    const huge = await send(
      Buffer.concat([PNG, Buffer.alloc(5.5 * 1024 * 1024)]),
      'image/png',
      'screenshot',
    );
    expect(huge.status).toBe(413);
    expect((await send(PNG, 'image/png', 'screenshot')).status).toBe(200);
  });
});

const PASSWORD_PLACEHOLDER = 'Passw0rd!x';

describe('rate limiting', () => {
  it('returns 429 in the standard envelope once the limit is hit', async () => {
    const app = express();
    app.use(createLimiter({ windowMs: 60000, max: 2 }));
    app.get('/ping', (_req, res) => res.json({ ok: true }));
    expect((await request(app).get('/ping')).status).toBe(200);
    expect((await request(app).get('/ping')).status).toBe(200);
    const limited = await request(app).get('/ping');
    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({
      success: false,
      error: { code: 'RATE_LIMITED', message: 'Too many requests, please try again later' },
    });
    expect(limited.headers['ratelimit-limit'] || limited.headers['ratelimit-policy']).toBeDefined();
  });
});
