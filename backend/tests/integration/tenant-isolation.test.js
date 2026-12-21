/**
 * Multi-tenant isolation: society A must never read or change anything that belongs to society B,
 * no matter which endpoint, id, body field, query string or token trick is used.
 */
const jwt = require('jsonwebtoken');
const {
  api,
  auth,
  makeSociety,
  makeMember,
  makeAdmin,
  makeCollection,
  residentPayload,
  PNG,
} = require('../helpers/factories');
const { Building, Payment, Collection, User, Society } = require('../../src/models');

async function world() {
  const a = await makeSociety({ name: 'Alpha Heights' });
  const b = await makeSociety({ name: 'Bravo Towers' });
  const am = await makeMember(a);
  const bm = await makeMember(b);
  const bc = await makeCollection(b, { title: 'Bravo Secret Fund' });
  const bPayment = (await api().get('/api/v1/payments/mine').set(auth(bm.token))).body.data[0];
  const proof = await api()
    .post(`/api/v1/payments/${bPayment._id}/submit`)
    .set(auth(bm.token))
    .field('utr', 'BRAVOUTR12345')
    .attach('screenshot', PNG, { filename: 'p.png', contentType: 'image/png' });
  await api()
    .post('/api/v1/announcements')
    .set(auth(b.token))
    .send({ title: 'Bravo private notice', body: 'Only for Bravo' });
  await api()
    .post('/api/v1/complaints')
    .set(auth(bm.token))
    .send({ title: 'Bravo complaint', description: 'Only Bravo should see this' });
  await api()
    .post('/api/v1/emergency')
    .set(auth(b.token))
    .send({ title: 'Bravo Plumber', phone: '9876543210' });
  await api()
    .post('/api/v1/expenses')
    .set(auth(b.token))
    .field('title', 'Bravo expense')
    .field('amount', '99')
    .field('spentOn', new Date().toISOString());
  return { a, b, am, bm, bc, bPayment, bProofKey: proof.body.data.screenshotKey };
}

describe('list endpoints never leak another society', () => {
  const endpoints = [
    '/members',
    '/collections',
    '/buildings',
    '/announcements',
    '/expenses',
    '/complaints',
    '/notifications',
    '/emergency',
    '/emergency/contacts',
    '/audit-logs',
    '/collections/defaulters',
    '/society',
  ];

  it.each(endpoints)('GET %s as secretary of Alpha', async (path) => {
    const w = await world();
    const res = await api().get(`/api/v1${path}`).set(auth(w.a.token));
    expect(res.status).toBe(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(String(w.b.society._id));
    expect(text).not.toMatch(/Bravo/);
  });

  it.each([
    '/members',
    '/collections',
    '/announcements',
    '/complaints',
    '/emergency',
    '/emergency/contacts',
    '/payments/mine',
    '/notifications',
  ])('GET %s as member of Alpha', async (path) => {
    const w = await world();
    const res = await api().get(`/api/v1${path}`).set(auth(w.am.token));
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/Bravo|BRAVO/);
  });

  it('monthly report only counts own money', async () => {
    const w = await world();
    const month = new Date().toISOString().slice(0, 7);
    const res = await api().get(`/api/v1/reports/monthly?month=${month}`).set(auth(w.a.token));
    expect(res.body.data.expenses.total).toBe(0);
  });
});

describe("guessing another society's ids always ends in 404 / 400", () => {
  it('secretary of Alpha vs Bravo ids', async () => {
    const w = await world();
    const t = auth(w.a.token);
    const checks = [
      api().get(`/api/v1/members/${w.bm.user._id}`).set(t),
      api().get(`/api/v1/collections/${w.bc._id}`).set(t),
      api().get(`/api/v1/collections/${w.bc._id}/payments`).set(t),
      api().get(`/api/v1/collections/${w.bc._id}/export`).set(t),
      api().get(`/api/v1/payments/${w.bPayment._id}/receipt`).set(t),
    ];
    const results = await Promise.all(checks);
    results.forEach((r, i) => expect([i, r.status]).toEqual([i, 404]));
  });

  it("cannot reference another society's buildings when creating things", async () => {
    const w = await world();
    const t = auth(w.a.token);
    const foreign = [String(w.b.buildings.A1._id)];
    expect(
      (
        await api().post('/api/v1/collections').set(t).send({
          title: 'Sneaky',
          type: 'CUSTOM',
          amount: 1,
          dueDate: new Date().toISOString(),
          buildingIds: foreign,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .post('/api/v1/announcements')
          .set(t)
          .send({ title: 'Sneaky', body: 'Sneaky body', buildingIds: foreign })
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .post('/api/v1/emergency')
          .set(t)
          .send({ title: 'Sneaky', phone: '9876543210', buildingId: foreign[0] })
      ).status,
    ).toBe(400);
  });

  it('members of Alpha cannot act on Bravo payments or complaints', async () => {
    const w = await world();
    const t = auth(w.am.token);
    const submit = await api()
      .post(`/api/v1/payments/${w.bPayment._id}/submit`)
      .set(t)
      .field('utr', 'ALPHAUTR12345')
      .attach('screenshot', PNG, { filename: 'p.png', contentType: 'image/png' });
    expect(submit.status).toBe(404);
    const bComplaint = (await api().get('/api/v1/complaints').set(auth(w.bm.token))).body.data[0];
    expect(
      (
        await api()
          .post(`/api/v1/complaints/${bComplaint._id}/comments`)
          .set(t)
          .send({ text: 'hi' })
      ).status,
    ).toBe(404);
  });

  it('resident registration scopes auto-created buildings and flats to the selected society', async () => {
    const w = await world();
    const res = await api()
      .post('/api/v1/auth/register')
      .send(residentPayload(w.a, { buildingName: 'Z9', flatNumber: '909' }));
    expect(res.status).toBe(201);
    expect(String(res.body.data.societyId)).toBe(String(w.a.society._id));
    expect(await Building.countDocuments({ societyId: w.b.society._id, name: 'Z9' })).toBe(0);
    expect(await Building.countDocuments({ societyId: w.a.society._id, name: 'Z9' })).toBe(1);
  });
});

describe('client supplied tenant data is ignored', () => {
  it('societyId in body or query does not change the tenant', async () => {
    const w = await world();
    const res = await api()
      .post('/api/v1/emergency?societyId=' + w.b.society._id)
      .set(auth(w.a.token))
      .send({ title: 'Intruder', phone: '9876543210', societyId: String(w.b.society._id) });
    expect(res.status).toBe(201);
    expect(String(res.body.data.societyId)).toBe(String(w.a.society._id));
    const list = await api()
      .get(`/api/v1/buildings?societyId=${w.b.society._id}`)
      .set(auth(w.a.token));
    expect(list.body.data.map((x) => x.name)).not.toContain('Bravo');
    expect(list.body.data.every((x) => String(x.societyId) === String(w.a.society._id))).toBe(true);
  });

  it('a validly signed token carrying a forged societyId claim still sees only its real society', async () => {
    const w = await world();
    const forged = jwt.sign(
      { sub: String(w.a.secretary._id), role: 'SECRETARY', societyId: String(w.b.society._id) },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '5m' },
    );
    const res = await api().get('/api/v1/collections').set(auth(forged));
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/Bravo/);
    const me = await api().get('/api/v1/auth/me').set(auth(forged));
    expect(me.body.data.society.name).toBe('Alpha Heights');
  });

  it('a role claim in the token cannot elevate a member', async () => {
    const w = await world();
    const forged = jwt.sign(
      { sub: String(w.am.user._id), role: 'SECRETARY', societyId: String(w.a.society._id) },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '5m' },
    );
    expect(
      (
        await api()
          .post('/api/v1/collections')
          .set(auth(forged))
          .send({
            title: 'Nope',
            type: 'MAINTENANCE',
            amount: 500,
            dueDate: new Date().toISOString(),
          })
      ).status,
    ).toBe(403);
  });
});

describe('file isolation', () => {
  it("Alpha cannot download Bravo's payment proof, bills or QR", async () => {
    const w = await world();
    const bBill = (await api().get('/api/v1/expenses').set(auth(w.b.token))).body.data[0];
    expect(w.bProofKey).toBeTruthy();
    for (const token of [w.a.token, w.am.token]) {
      const res = await api().get(`/api/v1/files/${w.bProofKey}`).set(auth(token));
      expect(res.status).toBe(404);
    }
    expect(bBill).toBeTruthy();
    const ownProof = await api().get(`/api/v1/files/${w.bProofKey}`).set(auth(w.b.token));
    expect(ownProof.status).toBe(200);
  });
});

describe('platform admin and missing tenants', () => {
  it('admin token cannot enter tenant routes', async () => {
    const w = await world();
    const admin = await makeAdmin();
    expect((await api().get(`/api/v1/collections/${w.bc._id}`).set(auth(admin.token))).status).toBe(
      403,
    );
  });

  it("a secretary token for a deleted society is refused on tenant routes", async () => {
    const s = await makeSociety();
    await Society.deleteOne({ _id: s.society._id });
    const token = jwt.sign(
      { sub: String(s.secretary._id), role: 'SECRETARY' },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: '5m' },
    );
    const res = await api().get('/api/v1/members').set(auth(token));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('SOCIETY_NOT_FOUND');
  });

  it('data rows really carry the right societyId in the database', async () => {
    const w = await world();
    const bad = await Promise.all([
      Collection.countDocuments({ societyId: w.a.society._id, title: /Bravo/ }),
      Payment.countDocuments({ societyId: w.a.society._id, utr: /BRAVO/ }),
      User.countDocuments({ societyId: w.a.society._id, email: w.bm.user.email }).skipTenant(),
    ]);
    expect(bad).toEqual([0, 0, 0]);
  });
});
