const {
  api,
  auth,
  makeSociety,
  makeMember,
  makeCollection,
  PNG,
  PDF,
} = require('../helpers/factories');
const { Payment, Expense } = require('../../src/models');

const addExpense = (s, fields = {}, file) => {
  const body = {
    title: 'Lift repair',
    category: 'REPAIRS',
    amount: '2500',
    spentOn: new Date().toISOString(),
    ...fields,
  };
  const req = api().post('/api/v1/expenses').set(auth(s.token));
  Object.entries(body).forEach(([k, v]) => v !== undefined && req.field(k, v));
  return file
    ? req.attach('bill', file.buffer, { filename: file.name, contentType: file.type })
    : req;
};

describe('expenses', () => {
  it('records an expense with a bill and serves the bill to members', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const res = await addExpense(s, {}, { buffer: PDF, name: 'bill.pdf', type: 'application/pdf' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      title: 'Lift repair',
      amount: 2500,
      category: 'REPAIRS',
    });
    expect(res.body.data.billKey.startsWith(`${s.society._id}/bills/`)).toBe(true);
    expect(res.body.data.billKey.endsWith('.pdf')).toBe(true);
    const file = await api().get(`/api/v1/files/${res.body.data.billKey}`).set(auth(m.token));
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('application/pdf');
  });

  it('works without a bill, with default category', async () => {
    const s = await makeSociety();
    const res = await addExpense(s, { category: undefined });
    expect(res.status).toBe(201);
    expect(res.body.data.category).toBe('OTHER');
    expect(res.body.data.billKey).toBeUndefined();
  });

  it.each([
    ['negative amount', { amount: '-1' }],
    ['zero amount', { amount: '0' }],
    ['unknown category', { category: 'PARTY' }],
    ['bad date', { spentOn: 'yesterday' }],
    ['short title', { title: 'x' }],
  ])('validation: %s', async (_l, patch) => {
    const s = await makeSociety();
    expect((await addExpense(s, patch)).status).toBe(400);
  });

  it('rejects dangerous or oversized uploads', async () => {
    const s = await makeSociety();
    const exe = await addExpense(
      s,
      {},
      {
        buffer: Buffer.from('MZ\u0090\u0000\u0003 fake exe content'),
        name: 'a.exe',
        type: 'application/x-msdownload',
      },
    );
    expect(exe.status).toBe(400);
    expect(exe.body.error.code).toBe('INVALID_FILE_TYPE');
    const spoofed = await addExpense(
      s,
      {},
      {
        buffer: Buffer.from('<script>alert(1)</script> padding padding'),
        name: 'a.png',
        type: 'image/png',
      },
    );
    expect(spoofed.body.error.code).toBe('INVALID_FILE_CONTENT');
    const big = Buffer.concat([PNG, Buffer.alloc(6 * 1024 * 1024)]);
    const huge = await addExpense(s, {}, { buffer: big, name: 'big.png', type: 'image/png' });
    expect(huge.status).toBe(413);
    expect(huge.body.error.code).toBe('FILE_TOO_LARGE');
    expect(await Expense.countDocuments({ societyId: s.society._id })).toBe(0);
  });

  it('lists with month filter + pagination and is readable by members only', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    await addExpense(s, { title: 'October bill', spentOn: '2026-10-15T00:00:00Z' });
    await addExpense(s, { title: 'November bill A', spentOn: '2026-11-02T00:00:00Z' });
    await addExpense(s, { title: 'November bill B', spentOn: '2026-11-20T00:00:00Z' });
    const nov = await api().get('/api/v1/expenses?month=2026-11').set(auth(m.token));
    expect(nov.body.data.map((e) => e.title)).toEqual(['November bill B', 'November bill A']);
    expect(nov.body.meta.total).toBe(2);
    const page = await api().get('/api/v1/expenses?limit=1&page=3').set(auth(s.token));
    expect(page.body.data).toHaveLength(1);
    expect((await api().get('/api/v1/expenses?month=2026-99').set(auth(s.token))).status).toBe(400);
    expect((await addExpense({ token: m.token })).status).toBe(403);
  });

  it('deletes (secretary only) and audits', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const created = await addExpense(s, {}, { buffer: PNG, name: 'b.png', type: 'image/png' });
    const id = created.body.data._id;
    expect((await api().delete(`/api/v1/expenses/${id}`).set(auth(m.token))).status).toBe(403);
    expect((await api().delete(`/api/v1/expenses/${id}`).set(auth(s.token))).status).toBe(200);
    expect((await api().delete(`/api/v1/expenses/${id}`).set(auth(s.token))).status).toBe(404);
    const actions = (await api().get('/api/v1/audit-logs').set(auth(s.token))).body.data.map(
      (l) => l.action,
    );
    expect(actions).toEqual(expect.arrayContaining(['EXPENSE_RECORDED', 'EXPENSE_DELETED']));
  });
});

describe('monthly transparency report', () => {
  const markPaid = (s, amount, verifiedAt, count = 1) =>
    Payment.find({ societyId: s.society._id, status: 'PENDING' })
      .limit(count)
      .then((docs) =>
        Promise.all(
          docs.map((d) =>
            Payment.updateOne(
              { _id: d._id, societyId: s.society._id },
              { status: 'PAID', amount, verifiedAt },
            ),
          ),
        ),
      );

  it('computes income, expenses, net and running balance across months', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    await makeCollection(s, { title: 'Maintenance', amount: 1000 });
    await markPaid(s, 1000, new Date('2026-10-10T00:00:00Z'), 1); // October income
    await markPaid(s, 1000, new Date('2026-11-05T00:00:00Z'), 2); // November income
    await addExpense(s, { amount: '700', category: 'CLEANING', spentOn: '2026-10-20T00:00:00Z' });
    await addExpense(s, { amount: '800', category: 'SECURITY', spentOn: '2026-11-03T00:00:00Z' });
    await addExpense(s, { amount: '300', category: 'SECURITY', spentOn: '2026-11-25T00:00:00Z' });

    const res = await api().get('/api/v1/reports/monthly?month=2026-11').set(auth(m.token));
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      month: '2026-11',
      openingBalance: 300, // Oct: 1000 in - 700 out
      net: 900, // 2000 in - 1100 out
      closingBalance: 1200,
    });
    expect(res.body.data.income).toMatchObject({ total: 2000, payments: 2 });
    expect(res.body.data.income.byCollection[0]).toMatchObject({
      title: 'Maintenance',
      total: 2000,
      count: 2,
    });
    expect(res.body.data.expenses).toMatchObject({ total: 1100 });
    expect(res.body.data.expenses.byCategory[0]).toMatchObject({
      category: 'SECURITY',
      total: 1100,
      count: 2,
    });
  });

  it('returns zeros for an empty month, and a negative balance when spending exceeds income', async () => {
    const s = await makeSociety();
    const empty = await api().get('/api/v1/reports/monthly?month=2026-01').set(auth(s.token));
    expect(empty.body.data).toMatchObject({ openingBalance: 0, net: 0, closingBalance: 0 });
    expect(empty.body.data.income.byCollection).toEqual([]);
    await addExpense(s, { amount: '5000', spentOn: '2026-02-10T00:00:00Z' });
    const feb = await api().get('/api/v1/reports/monthly?month=2026-02').set(auth(s.token));
    expect(feb.body.data).toMatchObject({ net: -5000, closingBalance: -5000 });
  });

  it('counts only PAID payments and validates the month', async () => {
    const s = await makeSociety();
    await makeCollection(s, { amount: 1000 });
    await Payment.updateMany(
      { societyId: s.society._id },
      { status: 'SUBMITTED', verifiedAt: new Date() },
    );
    const month = new Date().toISOString().slice(0, 7);
    const res = await api().get(`/api/v1/reports/monthly?month=${month}`).set(auth(s.token));
    expect(res.body.data.income.total).toBe(0);
    expect((await api().get('/api/v1/reports/monthly').set(auth(s.token))).status).toBe(400);
    expect(
      (await api().get('/api/v1/reports/monthly?month=2026-13').set(auth(s.token))).status,
    ).toBe(400);
    expect((await api().get('/api/v1/reports/monthly?month=2026-11')).status).toBe(401);
  });
});
