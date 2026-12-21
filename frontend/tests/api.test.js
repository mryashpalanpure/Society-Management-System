import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  del,
  downloadFile,
  fetchBlob,
  get,
  getPage,
  handleAuthFailure,
  http,
  patch,
  post,
  put,
  tokenStore,
} from '../src/lib/api';

const ok = (data, extra = {}) => ({
  status: 200,
  statusText: 'OK',
  headers: {},
  config: {},
  data: { success: true, data, ...extra },
});

describe('tokenStore', () => {
  it('stores, reads and clears tokens; survives corrupt JSON', () => {
    expect(tokenStore.get()).toBeNull();
    tokenStore.set({ accessToken: 'a', refreshToken: 'r' });
    expect(tokenStore.get()).toEqual({ accessToken: 'a', refreshToken: 'r' });
    tokenStore.clear();
    expect(tokenStore.get()).toBeNull();
    localStorage.removeItem('societyhub.auth');
    sessionStorage.setItem('societyhub.auth', '{broken');
    expect(tokenStore.get()).toBeNull();
  });

  it('uses sessionStorage so separate tabs do not overwrite each other', () => {
    tokenStore.set({ accessToken: 'tab-token', refreshToken: 'tab-refresh' });
    expect(sessionStorage.getItem('societyhub.auth')).toContain('tab-token');
    expect(localStorage.getItem('societyhub.auth')).toBeNull();
    tokenStore.clear();
  });
});

describe('http client', () => {
  let adapter;
  beforeEach(() => {
    adapter = vi.fn().mockImplementation(async (config) => ({
      ...ok({ url: config.url, auth: config.headers.Authorization }),
      config,
    }));
    http.defaults.adapter = adapter;
  });
  afterEach(() => vi.restoreAllMocks());

  it('attaches the bearer token when logged in and unwraps the envelope', async () => {
    tokenStore.set({ accessToken: 'tok', refreshToken: 'r' });
    expect(await get('/x')).toEqual({ url: '/x', auth: 'Bearer tok' });
    tokenStore.clear();
    expect((await get('/x')).auth).toBeUndefined();
  });

  it('exposes get/post/patch/put/del/getPage', async () => {
    expect(await post('/p', { a: 1 })).toBeTruthy();
    expect(await patch('/p', {})).toBeTruthy();
    expect(await put('/p', {})).toBeTruthy();
    expect(await del('/p')).toBeTruthy();
    adapter.mockResolvedValueOnce({ ...ok([1, 2], { meta: { total: 2 } }) });
    expect(await getPage('/list')).toEqual({ items: [1, 2], meta: { total: 2 } });
  });

  it('refreshes once on TOKEN_EXPIRED and replays the request', async () => {
    tokenStore.set({ accessToken: 'old', refreshToken: 'refresh-1' });
    const post_ = vi
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { data: { accessToken: 'new', refreshToken: 'refresh-2' } } });
    const error = {
      config: { url: '/members', headers: {} },
      response: { status: 401, data: { error: { code: 'TOKEN_EXPIRED' } } },
    };
    const res = await handleAuthFailure(error);
    expect(post_).toHaveBeenCalledWith(expect.stringContaining('/auth/refresh'), {
      refreshToken: 'refresh-1',
    });
    expect(tokenStore.get()).toEqual({ accessToken: 'new', refreshToken: 'refresh-2' });
    expect(res.data.data.auth).toBe('Bearer new');
  });

  it('shares one refresh between parallel failures', async () => {
    tokenStore.set({ accessToken: 'old', refreshToken: 'r1' });
    const post_ = vi
      .spyOn(axios, 'post')
      .mockResolvedValue({ data: { data: { accessToken: 'n', refreshToken: 'r2' } } });
    const make = (url) => ({
      config: { url, headers: {} },
      response: { status: 401, data: { error: { code: 'TOKEN_EXPIRED' } } },
    });
    await Promise.all([handleAuthFailure(make('/a')), handleAuthFailure(make('/b'))]);
    expect(post_).toHaveBeenCalledTimes(1);
  });

  it('logs the user out when the refresh fails', async () => {
    tokenStore.set({ accessToken: 'old', refreshToken: 'bad' });
    vi.spyOn(axios, 'post').mockRejectedValue(new Error('revoked'));
    const listener = vi.fn();
    window.addEventListener('societyhub:logout', listener);
    const error = {
      config: { url: '/x', headers: {} },
      response: { status: 401, data: { error: { code: 'TOKEN_EXPIRED' } } },
    };
    await expect(handleAuthFailure(error)).rejects.toBe(error);
    expect(tokenStore.get()).toBeNull();
    expect(listener).toHaveBeenCalled();
    window.removeEventListener('societyhub:logout', listener);
  });

  it('does not retry twice or for other errors', async () => {
    const post_ = vi.spyOn(axios, 'post');
    const retried = {
      config: { _retry: true },
      response: { status: 401, data: { error: { code: 'TOKEN_EXPIRED' } } },
    };
    await expect(handleAuthFailure(retried)).rejects.toBe(retried);
    const other = { config: {}, response: { status: 403, data: { error: { code: 'FORBIDDEN' } } } };
    await expect(handleAuthFailure(other)).rejects.toBe(other);
    const invalid = {
      config: {},
      response: { status: 401, data: { error: { code: 'TOKEN_INVALID' } } },
    };
    await expect(handleAuthFailure(invalid)).rejects.toBe(invalid);
    expect(post_).not.toHaveBeenCalled();
  });

  it('fetchBlob and downloadFile use blob responses', async () => {
    const blob = new Blob(['hello'], { type: 'text/plain' });
    adapter.mockResolvedValue({
      status: 200,
      statusText: 'OK',
      config: {},
      headers: { 'content-disposition': 'attachment; filename="report.csv"' },
      data: blob,
    });
    expect(await fetchBlob('soc/qr/a.png')).toBe(blob);
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    await downloadFile('/collections/1/export', 'fallback.csv');
    expect(click).toHaveBeenCalled();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    adapter.mockResolvedValue({
      status: 200,
      statusText: 'OK',
      config: {},
      headers: {},
      data: blob,
    });
    await downloadFile('/x', 'fallback.csv');
    expect(click).toHaveBeenCalledTimes(2);
  });
});
