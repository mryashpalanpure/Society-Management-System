const { api, auth, makeSociety, makeMember, makeAdmin, PNG, PDF } = require('../helpers/factories');

describe('platform admin: registered societies', () => {
  it('lists all registered societies immediately', async () => {
    const admin = await makeAdmin();
    await makeSociety({ name: 'Alpha CHS' });
    await makeSociety({ name: 'Beta CHS' });
    const all = await api().get('/api/v1/admin/societies').set(auth(admin.token));
    expect(all.status).toBe(200);
    expect(all.body.data).toHaveLength(2);
    expect(all.body.data.map((x) => x.name)).toEqual(
      expect.arrayContaining(['Alpha CHS', 'Beta CHS']),
    );
  });

  it('no longer exposes the manual status approval endpoint', async () => {
    const admin = await makeAdmin();
    const s = await makeSociety();
    const res = await api()
      .patch(`/api/v1/admin/societies/${s.society._id}/status`)
      .set(auth(admin.token))
      .send({ status: 'APPROVED' });
    expect(res.status).toBe(404);
  });

  it('is closed to secretaries, members and anonymous callers', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    expect((await api().get('/api/v1/admin/societies').set(auth(s.token))).status).toBe(403);
    expect((await api().get('/api/v1/admin/societies').set(auth(m.token))).status).toBe(403);
    expect((await api().get('/api/v1/admin/societies')).status).toBe(401);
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
  it('lists all registered societies without leaking personal data', async () => {
    await makeSociety({ name: 'Alpha Heights' });
    await makeSociety({ name: 'Beta Towers' });
    const res = await api().get('/api/v1/public/societies');
    expect(res.status).toBe(200);
    expect(res.body.data.map((x) => x.name)).toEqual(['Alpha Heights', 'Beta Towers']);
    expect(res.body.data[0].secretary).toBeUndefined(); // no personal data leaks
  });
});

describe('buildings (read-only)', () => {
  it('lists buildings with flat counts for secretary and members', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const list = await api().get('/api/v1/buildings').set(auth(s.token));
    expect(list.status).toBe(200);
    expect(list.body.data.map((b) => [b.name, b.flatCount])).toEqual([
      ['A1', 2],
      ['A2', 2],
    ]);
    expect((await api().get('/api/v1/buildings').set(auth(m.token))).status).toBe(200);
  });

  it('no longer exposes manual building or flat creation endpoints', async () => {
    const s = await makeSociety();
    expect(
      (await api().post('/api/v1/buildings').set(auth(s.token)).send({ name: 'A3' })).status,
    ).toBe(404);
    expect(
      (
        await api()
          .post(`/api/v1/buildings/${s.buildings.A1._id}/flats`)
          .set(auth(s.token))
          .send({ floors: 1, flatsPerFloor: 2 })
      ).status,
    ).toBe(404);
    expect(
      (await api().get(`/api/v1/buildings/${s.buildings.A1._id}/flats`).set(auth(s.token))).status,
    ).toBe(404);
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
