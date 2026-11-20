const {
  api,
  auth,
  makeSociety,
  makeMember,
  makeCollection,
  futureDate,
  PNG,
  mobileOf,
} = require('../helpers/factories');
const { sendMail } = require('../../src/utils/mailer');
const { Payment, Notification, Building } = require('../../src/models');

const png = { filename: 'proof.png', contentType: 'image/png' };
const submit = (token, paymentId, utr = 'UTR123456789', file = PNG) => {
  const req = api()
    .post(`/api/v1/payments/${paymentId}/submit`)
    .set(auth(token))
    .field('utr', utr)
    .field('method', 'UPI');
  return file ? req.attach('screenshot', file, png) : req;
};
const myPayment = async (m) =>
  (await api().get('/api/v1/payments/mine').set(auth(m.token))).body.data[0];
const verify = (s, id, body) =>
  api().patch(`/api/v1/payments/${id}/verify`).set(auth(s.token)).send(body);

async function setup() {
  const s = await makeSociety();
  const m1 = await makeMember(s, { building: 'A1', flatIndex: 0 });
  const m2 = await makeMember(s, { building: 'A1', flatIndex: 1 });
  const m3 = await makeMember(s, { building: 'A2', flatIndex: 0 });
  return { s, m1, m2, m3 };
}

describe('creating a collection', () => {
  it('creates one PENDING row per flat and notifies every active resident', async () => {
    const { s } = await setup();
    await makeMember(s, { building: 'A2', flatIndex: 1, status: 'PENDING' }); // must NOT be notified
    sendMail.mockClear();
    const res = await api()
      .post('/api/v1/collections')
      .set(auth(s.token))
      .send({ title: 'Diwali Chanda', type: 'FESTIVAL', amount: 500, dueDate: futureDate() });
    expect(res.status).toBe(201);
    expect(res.body.data.flatCount).toBe(4);
    expect(
      await Payment.countDocuments({
        societyId: s.society._id,
        collectionId: res.body.data._id,
        status: 'PENDING',
      }),
    ).toBe(4);
    expect(
      await Notification.countDocuments({ societyId: s.society._id, type: 'COLLECTION' }),
    ).toBe(3);
    expect(sendMail).toHaveBeenCalledTimes(3);
  });

  it('can target specific buildings only', async () => {
    const { s, m1, m3 } = await setup();
    const c = await makeCollection(s, {
      title: 'A2 Lift Repair',
      type: 'REPAIR_FUND',
      buildingIds: [String(s.buildings.A2._id)],
    });
    expect(c.flatCount).toBe(2);
    expect((await api().get('/api/v1/collections').set(auth(m1.token))).body.data).toHaveLength(0);
    expect((await api().get('/api/v1/collections').set(auth(m3.token))).body.data).toHaveLength(1);
    expect((await api().get(`/api/v1/collections/${c._id}`).set(auth(m1.token))).status).toBe(404);
  });

  it.each([
    ['zero amount', { amount: 0 }],
    ['negative amount', { amount: -5 }],
    ['unknown type', { type: 'LOAN' }],
    ['bad date', { dueDate: 'tomorrow-ish' }],
    ['short title', { title: 'ab' }],
    ['malformed building id', { buildingIds: ['nope'] }],
  ])('validation: %s', async (_l, patch) => {
    const { s } = await setup();
    const res = await api()
      .post('/api/v1/collections')
      .set(auth(s.token))
      .send({
        title: 'Maintenance',
        type: 'MAINTENANCE',
        amount: 100,
        dueDate: futureDate(),
        ...patch,
      });
    expect(res.status).toBe(400);
  });

  it('refuses unknown buildings and societies without flats', async () => {
    const { s } = await setup();
    const unknown = await api()
      .post('/api/v1/collections')
      .set(auth(s.token))
      .send({
        title: 'Maintenance',
        type: 'MAINTENANCE',
        amount: 100,
        dueDate: futureDate(),
        buildingIds: ['64b000000000000000000009'],
      });
    expect(unknown.status).toBe(400);
    const empty = await Building.create({ societyId: s.society._id, name: 'Empty' });
    const none = await api()
      .post('/api/v1/collections')
      .set(auth(s.token))
      .send({
        title: 'Maintenance',
        type: 'MAINTENANCE',
        amount: 100,
        dueDate: futureDate(),
        buildingIds: [String(empty._id)],
      });
    expect(none.status).toBe(400);
  });

  it('members cannot create collections', async () => {
    const { m1 } = await setup();
    const res = await api()
      .post('/api/v1/collections')
      .set(auth(m1.token))
      .send({ title: 'Maintenance', type: 'MAINTENANCE', amount: 100, dueDate: futureDate() });
    expect(res.status).toBe(403);
  });
});

describe('viewing collections', () => {
  it('secretary gets per-status stats, member gets own payment + bank details', async () => {
    const { s, m1 } = await setup();
    const saved = await api()
      .put('/api/v1/society/bank-details')
      .set(auth(s.token))
      .field('accountName', 'Prayosha CHS')
      .field('accountNumber', '123456789012')
      .field('ifsc', 'SBIN0001234')
      .field('bankName', 'SBI')
      .field('upiId', 'prayosha@sbi');
    expect(saved.status).toBe(200);
    const c = await makeCollection(s);

    const sec = await api().get('/api/v1/collections').set(auth(s.token));
    expect(sec.body.data[0].stats).toMatchObject({
      total: 4,
      byStatus: { PENDING: 4, PAID: 0 },
      collectedAmount: 0,
    });
    const secOne = await api().get(`/api/v1/collections/${c._id}`).set(auth(s.token));
    expect(secOne.body.data.stats.total).toBe(4);

    const mem = await api().get(`/api/v1/collections/${c._id}`).set(auth(m1.token));
    expect(mem.body.data.myPayment.status).toBe('PENDING');
    expect(mem.body.data.paymentInfo.bankDetails.ifsc).toBe('SBIN0001234');
    expect(mem.body.data.stats).toBeUndefined();
    expect(
      (await api().get('/api/v1/collections').set(auth(m1.token))).body.data[0].myPayment.status,
    ).toBe('PENDING');
  });

  it('404s for unknown collection ids', async () => {
    const { s } = await setup();
    expect(
      (await api().get('/api/v1/collections/64b000000000000000000009').set(auth(s.token))).status,
    ).toBe(404);
    expect((await api().get('/api/v1/collections/abc').set(auth(s.token))).status).toBe(400);
  });
});

describe('payment submission', () => {
  it('requires a screenshot and a well-formed UTR', async () => {
    const { s, m1 } = await setup();
    await makeCollection(s);
    const p = await myPayment(m1);
    const noFile = await submit(m1.token, p._id, 'UTR123456789', null);
    expect(noFile.status).toBe(400);
    expect(noFile.body.error.code).toBe('FILE_REQUIRED');
    expect((await submit(m1.token, p._id, 'short')).status).toBe(400);
    expect((await submit(m1.token, p._id, 'BAD UTR!!!!!!')).status).toBe(400);
  });

  it('moves PENDING -> SUBMITTED and alerts the secretary', async () => {
    const { s, m1 } = await setup();
    await makeCollection(s);
    const p = await myPayment(m1);
    const res = await submit(m1.token, p._id);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      status: 'SUBMITTED',
      utr: 'UTR123456789',
      method: 'UPI',
    });
    expect(res.body.data.screenshotKey.startsWith(`${s.society._id}/payments/`)).toBe(true);
    expect(
      await Notification.countDocuments({
        societyId: s.society._id,
        userId: s.secretary._id,
        type: 'PAYMENT',
      }),
    ).toBe(1);
  });

  it('cannot be submitted twice, and a UTR cannot be reused (even by another flat)', async () => {
    const { s, m1, m2 } = await setup();
    await makeCollection(s);
    const p1 = await myPayment(m1);
    const p2 = await myPayment(m2);
    expect((await submit(m1.token, p1._id)).status).toBe(200);
    const again = await submit(m1.token, p1._id, 'OTHERUTR12345');
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('INVALID_STATE');
    const reuse = await submit(m2.token, p2._id);
    expect(reuse.status).toBe(409);
    expect(reuse.body.error.code).toBe('DUPLICATE_UTR');
    expect((await myPayment(m2)).status).toBe('PENDING'); // failed submit left no trace
  });

  it("members cannot touch another flat's payment, secretaries cannot submit", async () => {
    const { s, m1, m2 } = await setup();
    await makeCollection(s);
    const p2 = await myPayment(m2);
    expect((await submit(m1.token, p2._id)).status).toBe(404);
    expect((await submit(s.token, p2._id)).status).toBe(403);
    expect((await submit(m1.token, '64b000000000000000000009')).status).toBe(404);
  });

  it('an OVERDUE payment can still be paid', async () => {
    const { s, m1 } = await setup();
    await makeCollection(s);
    await Payment.updateMany({ societyId: s.society._id }, { status: 'OVERDUE' });
    expect((await submit(m1.token, (await myPayment(m1))._id)).status).toBe(200);
  });
});

describe('secretary verification flow', () => {
  it('REJECT keeps a reason, member re-submits, APPROVE issues a receipt number', async () => {
    const { s, m1 } = await setup();
    await makeCollection(s);
    const p = await myPayment(m1);
    await submit(m1.token, p._id);

    expect((await verify(s, p._id, { decision: 'REJECTED' })).status).toBe(400);
    const rejected = await verify(s, p._id, {
      decision: 'REJECTED',
      reason: 'Amount does not match',
    });
    expect(rejected.body.data).toMatchObject({
      status: 'REJECTED',
      rejectionReason: 'Amount does not match',
    });
    const notified = await Notification.findOne({
      societyId: s.society._id,
      userId: m1.user._id,
      title: 'Payment rejected',
    });
    expect(notified.body).toMatch(/Amount does not match/);

    const reseen = await myPayment(m1);
    expect(reseen).toMatchObject({ status: 'REJECTED', rejectionReason: 'Amount does not match' });

    expect((await submit(m1.token, p._id, 'UTRNEW1234567')).body.data.status).toBe('SUBMITTED');
    const approved = await verify(s, p._id, { decision: 'APPROVED' });
    expect(approved.body.data.status).toBe('PAID');
    expect(approved.body.data.receiptNo).toMatch(/^RCT-\d{4}-[0-9A-F]{6}$/);
    expect(approved.body.data.rejectionReason).toBeUndefined();
    expect(approved.body.data.verifiedBy).toBe(String(s.secretary._id));
  });

  it('only SUBMITTED payments can be verified, and only by the secretary', async () => {
    const { s, m1 } = await setup();
    await makeCollection(s);
    const p = await myPayment(m1);
    const early = await verify(s, p._id, { decision: 'APPROVED' });
    expect(early.status).toBe(409);
    await submit(m1.token, p._id);
    expect(
      (
        await api()
          .patch(`/api/v1/payments/${p._id}/verify`)
          .set(auth(m1.token))
          .send({ decision: 'APPROVED' })
      ).status,
    ).toBe(403);
    await verify(s, p._id, { decision: 'APPROVED' });
    expect((await verify(s, p._id, { decision: 'REJECTED', reason: 'too late' })).status).toBe(409); // PAID is final
    expect((await verify(s, '64b000000000000000000009', { decision: 'APPROVED' })).status).toBe(
      404,
    );
    expect((await verify(s, p._id, { decision: 'MAYBE' })).status).toBe(400);
  });

  it('audits both decisions and updates collection stats', async () => {
    const { s, m1, m2 } = await setup();
    const c = await makeCollection(s, { amount: 1000 });
    const p1 = await myPayment(m1);
    const p2 = await myPayment(m2);
    await submit(m1.token, p1._id, 'UTRAAAA11111');
    await submit(m2.token, p2._id, 'UTRBBBB22222');
    await verify(s, p1._id, { decision: 'APPROVED' });
    await verify(s, p2._id, { decision: 'REJECTED', reason: 'blurry screenshot' });
    const stats = (await api().get(`/api/v1/collections/${c._id}`).set(auth(s.token))).body.data
      .stats;
    expect(stats.byStatus).toMatchObject({ PAID: 1, REJECTED: 1, PENDING: 2 });
    expect(stats.collectedAmount).toBe(1000);
    const actions = (await api().get('/api/v1/audit-logs').set(auth(s.token))).body.data.map(
      (l) => l.action,
    );
    expect(actions).toEqual(
      expect.arrayContaining(['PAYMENT_APPROVED', 'PAYMENT_REJECTED', 'COLLECTION_CREATED']),
    );
  });
});

describe('payment lists, CSV, receipts and proof files', () => {
  it('secretary lists payments per collection with filters and labels', async () => {
    const { s, m1 } = await setup();
    const c = await makeCollection(s);
    await submit(m1.token, (await myPayment(m1))._id);
    const all = await api().get(`/api/v1/collections/${c._id}/payments`).set(auth(s.token));
    expect(all.body.data).toHaveLength(4);
    expect(all.body.data[0]).toMatchObject({ building: 'A1', flat: '101' });
    const submitted = await api()
      .get(`/api/v1/collections/${c._id}/payments?status=SUBMITTED`)
      .set(auth(s.token));
    expect(submitted.body.data).toHaveLength(1);
    expect(submitted.body.data[0].resident).toBe(m1.user.name);
    expect(
      (await api().get(`/api/v1/collections/${c._id}/payments?status=NOPE`).set(auth(s.token)))
        .status,
    ).toBe(400);
    expect(
      (await api().get(`/api/v1/collections/${c._id}/payments`).set(auth(m1.token))).status,
    ).toBe(403);
  });

  it('exports a CSV with a header and one row per flat', async () => {
    const { s, m1 } = await setup();
    const c = await makeCollection(s, { title: 'Festival, "Special" Fund' });
    await submit(m1.token, (await myPayment(m1))._id);
    const res = await api().get(`/api/v1/collections/${c._id}/export`).set(auth(s.token));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toMatch(
      /attachment; filename="festival-special-fund\.csv"/,
    );
    const lines = res.text.split('\n');
    expect(lines[0]).toBe(
      'Building,Flat,Resident,Mobile,Amount,Status,Method,UTR,Submitted at,Verified at',
    );
    expect(lines).toHaveLength(5);
    expect(lines[1]).toContain('A1,101');
    expect(
      (await api().get(`/api/v1/collections/${c._id}/export`).set(auth(m1.token))).status,
    ).toBe(403);
  });

  it('serves a PDF receipt only for PAID payments, to the owner flat and the secretary', async () => {
    const { s, m1, m2 } = await setup();
    await makeCollection(s);
    const p = await myPayment(m1);
    expect((await api().get(`/api/v1/payments/${p._id}/receipt`).set(auth(m1.token))).status).toBe(
      409,
    );
    await submit(m1.token, p._id);
    await verify(s, p._id, { decision: 'APPROVED' });

    const own = await api()
      .get(`/api/v1/payments/${p._id}/receipt`)
      .set(auth(m1.token))
      .buffer(true)
      .parse((r, cb) => {
        const chunks = [];
        r.on('data', (c) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toBe('application/pdf');
    expect(own.body.subarray(0, 4).toString()).toBe('%PDF');
    expect(own.headers['content-disposition']).toMatch(/RCT-/);
    expect((await api().get(`/api/v1/payments/${p._id}/receipt`).set(auth(s.token))).status).toBe(
      200,
    );
    expect((await api().get(`/api/v1/payments/${p._id}/receipt`).set(auth(m2.token))).status).toBe(
      404,
    );
  });

  it('protects payment screenshots: owner + secretary only', async () => {
    const { s, m1, m2 } = await setup();
    await makeCollection(s);
    const submitted = await submit(m1.token, (await myPayment(m1))._id);
    const key = submitted.body.data.screenshotKey;
    expect((await api().get(`/api/v1/files/${key}`).set(auth(m1.token))).status).toBe(200);
    expect((await api().get(`/api/v1/files/${key}`).set(auth(s.token))).status).toBe(200);
    expect((await api().get(`/api/v1/files/${key}`).set(auth(m2.token))).status).toBe(404);
    expect((await api().get(`/api/v1/files/${key}`)).status).toBe(401);
    expect(
      (await api().get(`/api/v1/files/${s.society._id}/payments/missing.png`).set(auth(s.token)))
        .status,
    ).toBe(404);
    expect(
      (await api().get(`/api/v1/files/${s.society._id}/../../etc/passwd`).set(auth(s.token)))
        .status,
    ).toBe(404);
  });
});

describe('defaulters', () => {
  it('groups overdue flats with the resident contact, biggest debt first', async () => {
    const { s, m1, m2 } = await setup();
    const c1 = await makeCollection(s, { title: 'Maintenance Oct', amount: 1000 });
    await makeCollection(s, { title: 'Chanda', type: 'FESTIVAL', amount: 500 });
    const past = new Date(Date.now() - 5 * 86400000);
    await Payment.updateMany({ societyId: s.society._id }, { dueDate: past });
    // m2's flat pays Oct maintenance -> only owes the chanda
    const p2 = (await api().get('/api/v1/payments/mine').set(auth(m2.token))).body.data.find(
      (p) => p.collectionId._id === c1._id,
    );
    await submit(m2.token, p2._id);
    await verify(s, p2._id, { decision: 'APPROVED' });

    const res = await api().get('/api/v1/collections/defaulters').set(auth(s.token));
    expect(res.status).toBe(200);
    const byFlat = Object.fromEntries(res.body.data.map((d) => [`${d.building}-${d.flat}`, d]));
    expect(byFlat['A1-101']).toMatchObject({
      totalDue: 1500,
      resident: m1.user.name,
      mobile: m1.user.mobile,
    });
    expect(byFlat['A1-101'].items).toHaveLength(2);
    expect(byFlat['A1-102'].totalDue).toBe(500);
    expect(res.body.data[0].totalDue).toBeGreaterThanOrEqual(
      res.body.data[res.body.data.length - 1].totalDue,
    );
    expect((await api().get('/api/v1/collections/defaulters').set(auth(m1.token))).status).toBe(
      403,
    );
  });

  it('is empty when nothing is past due', async () => {
    const { s } = await setup();
    await makeCollection(s);
    expect(
      (await api().get('/api/v1/collections/defaulters').set(auth(s.token))).body.data,
    ).toEqual([]);
  });
});

describe('my payments', () => {
  it("lists only the flat's own payments, newest due first", async () => {
    const { s, m1, m3 } = await setup();
    await makeCollection(s, { title: 'Later', dueDate: futureDate(30) });
    await makeCollection(s, { title: 'Sooner', dueDate: futureDate(5) });
    const res = await api().get('/api/v1/payments/mine').set(auth(m1.token));
    expect(res.body.data.map((p) => p.collectionId.title)).toEqual(['Later', 'Sooner']);
    expect(res.body.data.every((p) => String(p.flatId) === String(m1.flat._id))).toBe(true);
    expect((await api().get('/api/v1/payments/mine').set(auth(s.token))).status).toBe(403);
    expect((await api().get('/api/v1/payments/mine').set(auth(m3.token))).body.data).toHaveLength(
      2,
    );
    expect(mobileOf(1)).toBeTruthy();
  });
});
