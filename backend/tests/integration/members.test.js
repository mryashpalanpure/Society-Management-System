const { api, auth, makeSociety, makeMember } = require('../helpers/factories');
const { User } = require('../../src/models');

describe('resident directory', () => {
  it('secretary sees every family with full details, filters and pagination', async () => {
    const s = await makeSociety();
    const a = await makeMember(s, { building: 'A1', flatIndex: 0 });
    await makeMember(s, { building: 'A2', flatIndex: 0 });
    await makeMember(s, { building: 'A2', flatIndex: 1, status: 'PENDING' });

    const all = await api().get('/api/v1/members').set(auth(s.token));
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(3);
    expect(all.body.meta).toMatchObject({ total: 3, page: 1 });
    const row = all.body.data.find((u) => u._id === String(a.user._id));
    expect(row).toMatchObject({ building: 'A1', flat: '101', mobile: a.user.mobile });
    expect(row.emergencyContact.name).toBe('Uncle');
    expect(row.family.members).toHaveLength(1);
    expect(row.passwordHash).toBeUndefined();

    const pending = await api().get('/api/v1/members?status=PENDING').set(auth(s.token));
    expect(pending.body.data).toHaveLength(1);
    const a2 = await api()
      .get(`/api/v1/members?buildingId=${s.buildings.A2._id}`)
      .set(auth(s.token));
    expect(a2.body.data).toHaveLength(2);
    const page = await api().get('/api/v1/members?limit=2&page=2').set(auth(s.token));
    expect(page.body.data).toHaveLength(1);
    expect(page.body.meta.totalPages).toBe(2);
  });

  it('searches by name safely (regex characters are escaped)', async () => {
    const s = await makeSociety();
    const a = await makeMember(s);
    const hit = await api()
      .get(`/api/v1/members?q=${encodeURIComponent(a.user.name.slice(0, 6))}`)
      .set(auth(s.token));
    expect(hit.body.data).toHaveLength(1);
    const evil = await api()
      .get(`/api/v1/members?q=${encodeURIComponent('.*')}`)
      .set(auth(s.token));
    expect(evil.status).toBe(200);
    expect(evil.body.data).toHaveLength(0);
  });

  it('members see only ACTIVE neighbours of their own building, with limited fields', async () => {
    const s = await makeSociety();
    const me = await makeMember(s, { building: 'A1', flatIndex: 0 });
    const neighbour = await makeMember(s, { building: 'A1', flatIndex: 1 });
    await makeMember(s, { building: 'A2', flatIndex: 0 });
    await makeMember(s, { building: 'A1', flatIndex: 0, status: 'PENDING' }).catch(() => null);

    const res = await api().get('/api/v1/members').set(auth(me.token));
    expect(res.status).toBe(200);
    expect(res.body.data.map((u) => u._id).sort()).toEqual(
      [String(me.user._id), String(neighbour.user._id)].sort(),
    );
    const text = JSON.stringify(res.body.data);
    expect(text).not.toMatch(/mobile|emergencyContact|family|email/);
    expect(res.body.data[0]).toMatchObject({ building: 'A1' });
  });

  it('members cannot widen the view with query parameters', async () => {
    const s = await makeSociety();
    const me = await makeMember(s, { building: 'A1' });
    const other = await makeMember(s, { building: 'A2' });
    const res = await api()
      .get(`/api/v1/members?buildingId=${s.buildings.A2._id}&status=PENDING`)
      .set(auth(me.token));
    expect(res.body.data.map((u) => u._id)).not.toContain(String(other.user._id));
  });

  it('only the secretary can read one member in full', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const ok = await api().get(`/api/v1/members/${m.user._id}`).set(auth(s.token));
    expect(ok.status).toBe(200);
    expect(ok.body.data.emergencyContact.mobile).toBe(m.user.emergencyContact.mobile);
    expect((await api().get(`/api/v1/members/${m.user._id}`).set(auth(m.token))).status).toBe(403);
    expect((await api().get(`/api/v1/members/${s.secretary._id}`).set(auth(s.token))).status).toBe(
      404,
    ); // not a MEMBER
    expect(
      (await api().get('/api/v1/members/64b000000000000000000009').set(auth(s.token))).status,
    ).toBe(404);
  });
});

describe('member approval endpoint removed', () => {
  it('no longer exposes PATCH /members/:id/review', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const res = await api()
      .patch(`/api/v1/members/${m.user._id}/review`)
      .set(auth(s.token))
      .send({ decision: 'APPROVE' });
    expect(res.status).toBe(404);
  });
});

describe('PATCH /members/me', () => {
  it('lets a resident update family and emergency contact', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const res = await api()
      .patch('/api/v1/members/me')
      .set(auth(m.token))
      .send({
        family: {
          headName: 'Updated Head',
          members: [
            { name: 'Anita', age: 30, relation: 'Wife' },
            { name: 'Rohan', age: 2, relation: 'Son' },
          ],
        },
        emergencyContact: { name: 'Sister', relation: 'Sister', mobile: '9123456780' },
      });
    expect(res.status).toBe(200);
    expect(res.body.data.family.members).toHaveLength(2);
    expect(res.body.data.emergencyContact.name).toBe('Sister');
  });

  it('resets mobile verification when the number changes, keeps it when unchanged', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    await User.updateOne({ _id: m.user._id, societyId: s.society._id }, { mobileVerified: true });
    const same = await api()
      .patch('/api/v1/members/me')
      .set(auth(m.token))
      .send({ mobile: m.user.mobile });
    expect(same.body.data.mobileVerified).toBe(true);
    const changed = await api()
      .patch('/api/v1/members/me')
      .set(auth(m.token))
      .send({ mobile: '9999999999' });
    expect(changed.body.data).toMatchObject({ mobile: '9999999999', mobileVerified: false });
  });

  it('validates input and is member-only', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    expect((await api().patch('/api/v1/members/me').set(auth(m.token)).send({})).status).toBe(400);
    expect(
      (await api().patch('/api/v1/members/me').set(auth(m.token)).send({ mobile: '12' })).status,
    ).toBe(400);
    expect(
      (await api().patch('/api/v1/members/me').set(auth(s.token)).send({ mobile: '9999999999' }))
        .status,
    ).toBe(403);
  });
});

describe('emergency directory', () => {
  const add = (s, body) => api().post('/api/v1/emergency').set(auth(s.token)).send(body);

  it('shows society-wide numbers plus the viewer building numbers only', async () => {
    const s = await makeSociety();
    await add(s, { title: 'Ambulance', category: 'MEDICAL', phone: '108' });
    await add(s, {
      title: 'A1 Security',
      category: 'SECURITY',
      phone: '9876543210',
      buildingId: String(s.buildings.A1._id),
    });
    await add(s, {
      title: 'A2 Security',
      category: 'SECURITY',
      phone: '9876543211',
      buildingId: String(s.buildings.A2._id),
    });
    const a1 = await makeMember(s, { building: 'A1' });
    const a2 = await makeMember(s, { building: 'A2' });

    const titlesFor = async (token) =>
      (await api().get('/api/v1/emergency').set(auth(token))).body.data.map((x) => x.title).sort();
    expect(await titlesFor(a1.token)).toEqual(['A1 Security', 'Ambulance']);
    expect(await titlesFor(a2.token)).toEqual(['A2 Security', 'Ambulance']);
    expect(await titlesFor(s.token)).toHaveLength(3);
    const filtered = await api()
      .get(`/api/v1/emergency?buildingId=${s.buildings.A1._id}`)
      .set(auth(s.token));
    expect(filtered.body.data).toHaveLength(2);
  });

  it('validates, protects and deletes', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    expect((await add(s, { title: 'X', phone: '12' })).status).toBe(400);
    expect(
      (
        await add(s, {
          title: 'Plumber',
          phone: '9876543210',
          buildingId: '64b000000000000000000009',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .post('/api/v1/emergency')
          .set(auth(m.token))
          .send({ title: 'Plumber', phone: '9876543210' })
      ).status,
    ).toBe(403);
    const created = await add(s, { title: 'Plumber', category: 'PLUMBER', phone: '9876543210' });
    expect(created.status).toBe(201);
    expect(
      (await api().delete(`/api/v1/emergency/${created.body.data._id}`).set(auth(m.token))).status,
    ).toBe(403);
    expect(
      (await api().delete(`/api/v1/emergency/${created.body.data._id}`).set(auth(s.token))).status,
    ).toBe(200);
    expect(
      (await api().delete(`/api/v1/emergency/${created.body.data._id}`).set(auth(s.token))).status,
    ).toBe(404);
  });

  it('shares resident emergency contacts across the whole society without exposing private fields', async () => {
    const s = await makeSociety();
    const otherSociety = await makeSociety({ name: 'Other Society' });
    const yash = await makeMember(s, { building: 'A1', flatIndex: 0 });
    await api()
      .patch('/api/v1/members/me')
      .set(auth(yash.token))
      .send({
        emergencyContact: { name: 'Yash Brother', relation: 'Brother', mobile: '9123456789' },
      });
    // Newly registered resident in a different building (A2)
    const shaurya = await makeMember(s, { building: 'A2', flatIndex: 0 });
    // Resident in another society must NOT appear
    const outsider = await makeMember(otherSociety, { building: 'A1', flatIndex: 0 });
    await api()
      .patch('/api/v1/members/me')
      .set(auth(outsider.token))
      .send({
        emergencyContact: { name: 'Outsider Contact', relation: 'Friend', mobile: '9988776655' },
      });

    for (const token of [shaurya.token, yash.token, s.token]) {
      const res = await api().get('/api/v1/emergency/contacts').set(auth(token));
      expect(res.status).toBe(200);
      expect(res.body.data.map((m) => m._id).sort()).toEqual(
        [String(yash.user._id), String(shaurya.user._id)].sort(),
      );
      const yashRow = res.body.data.find((m) => m._id === String(yash.user._id));
      expect(yashRow).toMatchObject({
        name: yash.user.name,
        building: 'A1',
        flat: '101',
        emergencyContact: { name: 'Yash Brother', relation: 'Brother', mobile: '9123456789' },
      });
      expect(yashRow.email).toBeUndefined();
      expect(yashRow.mobile).toBeUndefined();
      expect(yashRow.family).toBeUndefined();
      expect(yashRow.passwordHash).toBeUndefined();
    }
  });
});

describe('audit log', () => {
  it('is secretary-only and paginated', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    await api()
      .post('/api/v1/emergency')
      .set(auth(s.token))
      .send({ title: 'Gate Security', phone: '9876543210' });
    const logs = await api().get('/api/v1/audit-logs?limit=1').set(auth(s.token));
    expect(logs.status).toBe(200);
    expect(logs.body.data[0]).toMatchObject({
      action: 'EMERGENCY_CONTACT_ADDED',
      actorName: s.secretary.name,
    });
    expect(logs.body.meta.limit).toBe(1);
    expect((await api().get('/api/v1/audit-logs').set(auth(m.token))).status).toBe(403);
  });
});
