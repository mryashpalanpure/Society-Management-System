const { api, auth, makeSociety, makeMember, makeAdmin, PNG, PDF } = require('../helpers/factories');
const { sendMail } = require('../../src/utils/mailer');
const { Building, Flat } = require('../../src/models');

describe('platform admin: society approval', () => {
  it('lists societies with a status filter', async () => {
    const admin = await makeAdmin();
    await makeSociety({ status: 'PENDING' });
    await makeSociety({ status: 'APPROVED' });
    const all = await api().get('/api/v1/admin/societies').set(auth(admin.token));
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(2);
    const pending = await api()
      .get('/api/v1/admin/societies?status=PENDING')
      .set(auth(admin.token));
    expect(pending.body.data).toHaveLength(1);
    expect(pending.body.data[0].status).toBe('PENDING');
    expect(
      (await api().get('/api/v1/admin/societies?status=BOGUS').set(auth(admin.token))).status,
    ).toBe(400);
  });

  it('approves a society, e-mails the secretary and unlocks login', async () => {
    const admin = await makeAdmin();
    const s = await makeSociety({ status: 'PENDING' });
    const res = await api()
      .patch(`/api/v1/admin/societies/${s.society._id}/status`)
      .set(auth(admin.token))
      .send({ status: 'APPROVED' });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('APPROVED');
    expect(res.body.data.reviewedBy).toBe(String(admin.user._id));
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: s.society.secretary.email }),
    );
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ login: s.secretary.email, password: 'Passw0rd!x' });
    expect(login.status).toBe(200);
  });

  it('needs a reason to reject and stores it', async () => {
    const admin = await makeAdmin();
    const s = await makeSociety({ status: 'PENDING' });
    const url = `/api/v1/admin/societies/${s.society._id}/status`;
    expect(
      (await api().patch(url).set(auth(admin.token)).send({ status: 'REJECTED' })).status,
    ).toBe(400);
    const res = await api()
      .patch(url)
      .set(auth(admin.token))
      .send({ status: 'REJECTED', reason: 'Fake documents' });
    expect(res.body.data.status).toBe('REJECTED');
    expect(res.body.data.rejectionReason).toBe('Fake documents');
  });

  it('404s for an unknown society and 400s for a malformed id', async () => {
    const admin = await makeAdmin();
    const missing = await api()
      .patch('/api/v1/admin/societies/64b000000000000000000009/status')
      .set(auth(admin.token))
      .send({ status: 'APPROVED' });
    expect(missing.status).toBe(404);
    const bad = await api()
      .patch('/api/v1/admin/societies/not-an-id/status')
      .set(auth(admin.token))
      .send({ status: 'APPROVED' });
    expect(bad.status).toBe(400);
  });

  it('is closed to secretaries, members and anonymous callers', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    expect((await api().get('/api/v1/admin/societies').set(auth(s.token))).status).toBe(403);
    expect((await api().get('/api/v1/admin/societies').set(auth(m.token))).status).toBe(403);
    expect((await api().get('/api/v1/admin/societies')).status).toBe(401);
    expect(
      (
        await api()
          .patch(`/api/v1/admin/societies/${s.society._id}/status`)
          .set(auth(s.token))
          .send({ status: 'APPROVED' })
      ).status,
    ).toBe(403);
  });

  it('platform admin cannot reach tenant data', async () => {
    const admin = await makeAdmin();
    for (const url of [
      '/api/v1/members',
      '/api/v1/collections',
      '/api/v1/buildings',
      '/api/v1/society',
    ]) {
      const res = await api().get(url).set(auth(admin.token));
      expect(res.status).toBe(403);
    }
  });
});

describe('public registration lookups', () => {
  it('lists only approved societies', async () => {
    await makeSociety({ name: 'Approved Heights' });
    await makeSociety({ status: 'PENDING', name: 'Pending Towers' });
    const res = await api().get('/api/v1/public/societies');
    expect(res.status).toBe(200);
    expect(res.body.data.map((x) => x.name)).toEqual(['Approved Heights']);
    expect(res.body.data[0].secretary).toBeUndefined(); // no personal data leaks
  });

  it('lists buildings and flats (with occupancy) for an approved society', async () => {
    const s = await makeSociety();
    await makeMember(s, { status: 'PENDING', flatIndex: 0 });
    const buildings = await api().get(`/api/v1/public/societies/${s.society._id}/buildings`);
    expect(buildings.body.data.map((b) => b.name)).toEqual(['A1', 'A2']);
    const flats = await api().get(
      `/api/v1/public/societies/${s.society._id}/buildings/${s.buildings.A1._id}/flats`,
    );
    expect(flats.body.data.map((f) => [f.number, f.occupied])).toEqual([
      ['101', true],
      ['102', false],
    ]);
  });

  it('hides unapproved societies and mismatched building ids', async () => {
    const pending = await makeSociety({ status: 'PENDING' });
    expect(
      (await api().get(`/api/v1/public/societies/${pending.society._id}/buildings`)).status,
    ).toBe(404);
    const s = await makeSociety();
    const other = await makeSociety();
    const cross = await api().get(
      `/api/v1/public/societies/${s.society._id}/buildings/${other.buildings.A1._id}/flats`,
    );
    expect(cross.status).toBe(404);
    expect((await api().get('/api/v1/public/societies/xyz/buildings')).status).toBe(400);
  });
});

describe('buildings and flats', () => {
  it('creates buildings, rejects duplicates and invalid input', async () => {
    const s = await makeSociety();
    const ok = await api()
      .post('/api/v1/buildings')
      .set(auth(s.token))
      .send({ name: 'A3', floors: 4 });
    expect(ok.status).toBe(201);
    expect(String(ok.body.data.societyId)).toBe(String(s.society._id));
    expect(
      (await api().post('/api/v1/buildings').set(auth(s.token)).send({ name: 'A3' })).status,
    ).toBe(409);
    expect(
      (await api().post('/api/v1/buildings').set(auth(s.token)).send({ name: '' })).status,
    ).toBe(400);
    expect(
      (await api().post('/api/v1/buildings').set(auth(s.token)).send({ name: 'Z', floors: 0 }))
        .status,
    ).toBe(400);
  });

  it('ignores a client supplied societyId (tenant comes from the token)', async () => {
    const s = await makeSociety();
    const other = await makeSociety();
    const res = await api()
      .post('/api/v1/buildings')
      .set(auth(s.token))
      .send({ name: 'Sneaky', societyId: String(other.society._id) });
    expect(res.status).toBe(201);
    const stored = await Building.findOne({ name: 'Sneaky', societyId: s.society._id });
    expect(stored).toBeTruthy();
    expect(await Building.countDocuments({ name: 'Sneaky', societyId: other.society._id })).toBe(0);
  });

  it('bulk-generates flats by floors x flatsPerFloor and skips existing ones', async () => {
    const s = await makeSociety();
    const b = await api()
      .post('/api/v1/buildings')
      .set(auth(s.token))
      .send({ name: 'A3', floors: 3 });
    const url = `/api/v1/buildings/${b.body.data._id}/flats`;
    const first = await api().post(url).set(auth(s.token)).send({ floors: 3, flatsPerFloor: 4 });
    expect(first.status).toBe(201);
    expect(first.body.data).toEqual({ added: 12, skipped: 0 });
    const again = await api().post(url).set(auth(s.token)).send({ floors: 3, flatsPerFloor: 4 });
    expect(again.body.data).toEqual({ added: 0, skipped: 12 });
    const custom = await api()
      .post(url)
      .set(auth(s.token))
      .send({ numbers: ['G01', '101', 'G01'] });
    expect(custom.body.data).toEqual({ added: 1, skipped: 1 });
    const list = await api().get(url).set(auth(s.token));
    expect(list.body.data).toHaveLength(13);
    expect(
      await Flat.countDocuments({ buildingId: b.body.data._id, societyId: s.society._id }),
    ).toBe(13);
  });

  it('lists buildings with flat counts and validates flat requests', async () => {
    const s = await makeSociety();
    const list = await api().get('/api/v1/buildings').set(auth(s.token));
    expect(list.body.data.map((b) => [b.name, b.flatCount])).toEqual([
      ['A1', 2],
      ['A2', 2],
    ]);
    const url = `/api/v1/buildings/${s.buildings.A1._id}/flats`;
    expect((await api().post(url).set(auth(s.token)).send({})).status).toBe(400);
    expect(
      (
        await api()
          .post('/api/v1/buildings/64b000000000000000000009/flats')
          .set(auth(s.token))
          .send({ floors: 1, flatsPerFloor: 1 })
      ).status,
    ).toBe(404);
  });

  it('members may list buildings but not change them', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    expect((await api().get('/api/v1/buildings').set(auth(m.token))).status).toBe(200);
    expect(
      (await api().post('/api/v1/buildings').set(auth(m.token)).send({ name: 'X' })).status,
    ).toBe(403);
    expect(
      (await api().get(`/api/v1/buildings/${s.buildings.A1._id}/flats`).set(auth(m.token))).status,
    ).toBe(403);
  });
});

describe('society bank details + UPI QR', () => {
  const details = {
    accountName: 'Prayosha CHS',
    accountNumber: '123456789012',
    ifsc: 'SBIN0001234',
    bankName: 'SBI',
    upiId: 'prayosha@sbi',
  };
  const put = (s, token = s.token) => {
    const req = api().put('/api/v1/society/bank-details').set(auth(token));
    Object.entries(details).forEach(([k, v]) => req.field(k, v));
    return req;
  };

  it('stores details and an uploaded QR which members of the same society can open', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const res = await put(s).attach('qr', PNG, { filename: 'qr.png', contentType: 'image/png' });
    expect(res.status).toBe(200);
    expect(res.body.data.bankDetails.ifsc).toBe('SBIN0001234');
    expect(res.body.data.upiQrKey.startsWith(`${s.society._id}/qr/`)).toBe(true);

    const file = await api().get(`/api/v1/files/${res.body.data.upiQrKey}`).set(auth(m.token));
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/png');
    const mine = await api().get('/api/v1/society').set(auth(m.token));
    expect(mine.body.data.bankDetails.bankName).toBe('SBI');
  });

  it('works without a QR and validates the IFSC', async () => {
    const s = await makeSociety();
    expect((await put(s)).status).toBe(200);
    const bad = await api()
      .put('/api/v1/society/bank-details')
      .set(auth(s.token))
      .field('accountName', 'x y')
      .field('accountNumber', '1')
      .field('ifsc', 'bad')
      .field('bankName', 'SBI');
    expect(bad.status).toBe(400);
  });

  it('only the secretary can change it', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    expect((await put(s, m.token)).status).toBe(403);
  });

  it('rejects a PDF where an image is fine but a text file disguised as PNG is not', async () => {
    const s = await makeSociety();
    const spoof = await put(s).attach('qr', Buffer.from('this is not a png at all....'), {
      filename: 'qr.png',
      contentType: 'image/png',
    });
    expect(spoof.status).toBe(400);
    expect(spoof.body.error.code).toBe('INVALID_FILE_CONTENT');
    const pdf = await put(s).attach('qr', PDF, {
      filename: 'qr.pdf',
      contentType: 'application/pdf',
    });
    expect(pdf.status).toBe(200);
  });
});
