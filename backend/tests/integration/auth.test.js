const jwt = require('jsonwebtoken');
const {
  api,
  auth,
  makeSociety,
  makeMember,
  makeAdmin,
  residentPayload,
  PASSWORD,
  nextId,
} = require('../helpers/factories');
const { sendMail } = require('../../src/utils/mailer');
const { User, Notification, RefreshToken, Society } = require('../../src/models');

const societyBody = (n = nextId()) => ({
  society: { name: `Prayosha Prime ${n}`, address: '1 Park Road', city: 'Pune', pincode: '411001' },
  secretary: {
    name: 'Meera Joshi',
    email: `meera${n}@example.com`,
    mobile: '9876543210',
    username: `meera_${n}`,
    password: PASSWORD,
  },
});

describe('POST /auth/register-society', () => {
  it('registers a society immediately with its secretary and never leaks the password hash', async () => {
    const res = await api().post('/api/v1/auth/register-society').send(societyBody());
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.society.status).toBeUndefined();
    expect(res.body.data.secretary.role).toBe('SECRETARY');
    expect(res.body.data.secretary.passwordHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);

    const list = await api().get('/api/v1/public/societies');
    expect(list.body.data.map((s) => s._id)).toContain(res.body.data.society._id);
  });

  it('allows the secretary to log in immediately after registering', async () => {
    const body = societyBody();
    const reg = await api().post('/api/v1/auth/register-society').send(body);
    expect(reg.status).toBe(201);
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ login: body.secretary.username, password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.accessToken).toBeTruthy();

    const admin = await makeAdmin();
    const adminList = await api().get('/api/v1/admin/societies').set(auth(admin.token));
    expect(adminList.body.data.map((s) => s._id)).toContain(reg.body.data.society._id);
  });

  it('rejects duplicate secretary email / username', async () => {
    const body = societyBody();
    await api().post('/api/v1/auth/register-society').send(body);
    const other = societyBody();
    const dupEmail = await api()
      .post('/api/v1/auth/register-society')
      .send({ ...other, secretary: { ...other.secretary, email: body.secretary.email } });
    expect(dupEmail.status).toBe(409);
    expect(dupEmail.body.error.code).toBe('ACCOUNT_EXISTS');
    const dupUser = await api()
      .post('/api/v1/auth/register-society')
      .send({ ...other, secretary: { ...other.secretary, username: body.secretary.username } });
    expect(dupUser.status).toBe(409);
  });

  it('rejects a duplicate society name in the same city (case-insensitive) and leaves no orphan user', async () => {
    const body = societyBody();
    await api().post('/api/v1/auth/register-society').send(body);
    const other = societyBody();
    const res = await api()
      .post('/api/v1/auth/register-society')
      .send({ ...other, society: { ...other.society, name: body.society.name.toUpperCase() } });
    expect(res.status).toBe(409);
    expect(await User.countDocuments({ email: other.secretary.email }).skipTenant()).toBe(0);
  });

  it.each([
    [
      'weak password',
      (b) => ({ ...b, secretary: { ...b.secretary, password: 'weak' } }),
      'secretary.password',
    ],
    [
      'bad mobile',
      (b) => ({ ...b, secretary: { ...b.secretary, mobile: '12345' } }),
      'secretary.mobile',
    ],
    [
      'missing address',
      (b) => ({ ...b, society: { ...b.society, address: '' } }),
      'society.address',
    ],
  ])('validation: %s', async (_label, mutate, field) => {
    const res = await api().post('/api/v1/auth/register-society').send(mutate(societyBody()));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
  });
});

describe('POST /auth/login', () => {
  it('logs in with email or username and returns tokens', async () => {
    const s = await makeSociety();
    const byEmail = await api()
      .post('/api/v1/auth/login')
      .send({ login: s.secretary.email, password: PASSWORD });
    expect(byEmail.status).toBe(200);
    expect(byEmail.body.data.accessToken).toBeTruthy();
    expect(byEmail.body.data.refreshToken).toBeTruthy();
    expect(byEmail.body.data.user.passwordHash).toBeUndefined();
    const byName = await api()
      .post('/api/v1/auth/login')
      .send({ login: s.secretary.username.toUpperCase(), password: PASSWORD });
    expect(byName.status).toBe(200);
  });

  it('gives the same error for a wrong password and an unknown user (no enumeration)', async () => {
    const s = await makeSociety();
    const wrong = await api()
      .post('/api/v1/auth/login')
      .send({ login: s.secretary.email, password: 'Wrong@1234' });
    const unknown = await api()
      .post('/api/v1/auth/login')
      .send({ login: 'nobody@example.com', password: 'Wrong@1234' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error).toEqual(unknown.body.error);
  });

  it.each([['SUSPENDED', 'ACCOUNT_SUSPENDED']])('refuses a %s member', async (status, code) => {
    const s = await makeSociety();
    const m = await makeMember(s, { status });
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ login: m.user.email, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe(code);
  });

  it('validates the body shape (NoSQL operator objects are rejected)', async () => {
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ login: { $gt: '' }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });
});

describe('refresh token rotation', () => {
  it('rotates on every use and revokes the family when an old token is replayed', async () => {
    const s = await makeSociety();
    const first = s.session;
    const second = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(second.status).toBe(200);
    expect(second.body.data.refreshToken).not.toBe(first.refreshToken);

    const replay = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: first.refreshToken });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('TOKEN_REUSED');

    // the legitimately rotated token is dead too: the whole family was revoked
    const afterAttack = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: second.body.data.refreshToken });
    expect(afterAttack.status).toBe(401);
    expect(
      await RefreshToken.countDocuments({ userId: s.secretary._id, revokedAt: { $exists: false } }),
    ).toBe(0);
  });

  it('rejects garbage, access tokens and tokens signed with another secret', async () => {
    const s = await makeSociety();
    const garbage = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: 'x'.repeat(40) });
    expect(garbage.status).toBe(401);
    const asRefresh = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: s.session.accessToken });
    expect(asRefresh.status).toBe(401);
    const forged = jwt.sign(
      { sub: String(s.secretary._id), jti: 'abc' },
      'some-other-secret-some-other-secret-1',
    );
    expect((await api().post('/api/v1/auth/refresh').send({ refreshToken: forged })).status).toBe(
      401,
    );
  });

  it('rejects a validly signed token that has no database record', async () => {
    const s = await makeSociety();
    const orphan = jwt.sign(
      { sub: String(s.secretary._id), jti: 'unknown-jti' },
      process.env.JWT_REFRESH_SECRET,
    );
    const res = await api().post('/api/v1/auth/refresh').send({ refreshToken: orphan });
    expect(res.status).toBe(401);
  });

  it('refuses to refresh for a deactivated account', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    await User.updateOne({ _id: m.user._id }, { status: 'SUSPENDED' }).skipTenant();
    const res = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: m.session.refreshToken });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });

  it('logout revokes the token; invalid logout tokens are harmless', async () => {
    const s = await makeSociety();
    const out = await api()
      .post('/api/v1/auth/logout')
      .send({ refreshToken: s.session.refreshToken });
    expect(out.status).toBe(200);
    const again = await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: s.session.refreshToken });
    expect(again.status).toBe(401);
    const bogus = await api()
      .post('/api/v1/auth/logout')
      .send({ refreshToken: 'y'.repeat(40) });
    expect(bogus.status).toBe(200);
  });
});

describe('GET /auth/me + access token handling', () => {
  it('returns user, society, building and flat for a resident', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const res = await api().get('/api/v1/auth/me').set(auth(m.token));
    expect(res.status).toBe(200);
    expect(res.body.data.society.name).toBe(s.society.name);
    expect(res.body.data.building.name).toBe('A1');
    expect(res.body.data.flat.number).toBe('101');
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });

  it('works for the platform admin (no society)', async () => {
    const admin = await makeAdmin();
    const res = await api().get('/api/v1/auth/me').set(auth(admin.token));
    expect(res.status).toBe(200);
    expect(res.body.data.society).toBeUndefined();
  });

  it('rejects missing, malformed, tampered and expired tokens', async () => {
    const s = await makeSociety();
    expect((await api().get('/api/v1/auth/me')).status).toBe(401);
    expect((await api().get('/api/v1/auth/me').set('Authorization', 'Token abc')).status).toBe(401);
    const bad = await api()
      .get('/api/v1/auth/me')
      .set(auth(`${s.token}x`));
    expect(bad.body.error.code).toBe('TOKEN_INVALID');
    const expired = jwt.sign(
      { sub: String(s.secretary._id), role: 'SECRETARY' },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: -10 },
    );
    const res = await api().get('/api/v1/auth/me').set(auth(expired));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('stops honouring a valid token the moment the account is suspended', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    await User.updateOne({ _id: m.user._id }, { status: 'SUSPENDED' }).skipTenant();
    const res = await api().get('/api/v1/auth/me').set(auth(m.token));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('ACCOUNT_INACTIVE');
  });
});

describe('POST /auth/register (resident)', () => {
  it('creates an ACTIVE resident directly without OTP, saves mobile, auto-creates building/flat, and notifies the secretary', async () => {
    const s = await makeSociety();
    const payload = residentPayload(s, { buildingName: 'B2', flatNumber: '304' });

    const res = await api().post('/api/v1/auth/register').send(payload);
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('ACTIVE');
    expect(res.body.data.role).toBe('MEMBER');
    expect(res.body.data.mobile).toBe(payload.mobile);
    expect(res.body.data.passwordHash).toBeUndefined();

    expect(
      await Notification.countDocuments({ societyId: s.society._id, userId: s.secretary._id }),
    ).toBe(1);
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: s.secretary.email }));

    const loginRes = await api()
      .post('/api/v1/auth/login')
      .send({ login: payload.email, password: PASSWORD });
    expect(loginRes.status).toBe(200);
    const me = await api().get('/api/v1/auth/me').set(auth(loginRes.body.data.accessToken));
    expect(me.body.data.building.name).toBe('B2');
    expect(me.body.data.flat.number).toBe('304');
    expect(me.body.data.user.mobile).toBe(payload.mobile);
  });

  it('no longer exposes /auth/otp/send or /auth/otp/verify endpoints', async () => {
    expect((await api().post('/api/v1/auth/otp/send').send({ mobile: '9876500001' })).status).toBe(
      404,
    );
    expect(
      (await api().post('/api/v1/auth/otp/verify').send({ mobile: '9876500001', code: '123456' }))
        .status,
    ).toBe(404);
  });

  it('allows immediate login without secretary approval', async () => {
    const s = await makeSociety();
    const payload = residentPayload(s, { buildingName: 'C1', flatNumber: '201' });
    const reg = await api().post('/api/v1/auth/register').send(payload);
    expect(reg.status).toBe(201);
    expect(reg.body.data.status).toBe('ACTIVE');

    const loginRes = await api()
      .post('/api/v1/auth/login')
      .send({ login: payload.email, password: PASSWORD });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.accessToken).toBeTruthy();
  });

  it('reuses existing building (case-insensitive) and refuses a flat that already has a resident', async () => {
    const s = await makeSociety();
    const first = await api()
      .post('/api/v1/auth/register')
      .send(residentPayload(s, { buildingName: 'A1', flatNumber: '101' }));
    expect(first.status).toBe(201);
    const dup = await api()
      .post('/api/v1/auth/register')
      .send(residentPayload(s, { buildingName: 'a1', flatNumber: '101' }));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('FLAT_TAKEN');
  });

  it('validates buildingName, flatNumber and username uniqueness', async () => {
    const s = await makeSociety();
    expect(
      (await api().post('/api/v1/auth/register').send(residentPayload(s, { buildingName: '' })))
        .status,
    ).toBe(400);
    expect(
      (await api().post('/api/v1/auth/register').send(residentPayload(s, { flatNumber: '' })))
        .status,
    ).toBe(400);
    expect(
      (await api().post('/api/v1/auth/register').send(residentPayload(s, { username: 'ab' })))
        .status,
    ).toBe(400);
    const dupUser = await api()
      .post('/api/v1/auth/register')
      .send(residentPayload(s, { buildingName: 'D1', flatNumber: '101', username: s.secretary.username }));
    expect(dupUser.status).toBe(409);
    expect(dupUser.body.error.code).toBe('ACCOUNT_EXISTS');
  });

  it('allows a newly registered resident to log in by username and see previous society-wide records', async () => {
    const s = await makeSociety();
    const older = await makeMember(s, { building: 'A1', flatIndex: 0 });
    await api()
      .post('/api/v1/collections')
      .set(auth(s.token))
      .send({
        title: 'Old Society Maintenance',
        type: 'MAINTENANCE',
        amount: 1200,
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString(),
      });
    await api()
      .post('/api/v1/complaints')
      .set(auth(older.token))
      .send({ title: 'Parking gate broken', description: 'Gate sensor not working' });

    const payload = residentPayload(s, {
      buildingName: 'B9',
      flatNumber: '501',
      username: 'new_owner_501',
    });
    const reg = await api().post('/api/v1/auth/register').send(payload);
    expect(reg.status).toBe(201);
    expect(reg.body.data.username).toBe('new_owner_501');

    const loginRes = await api()
      .post('/api/v1/auth/login')
      .send({ login: 'NEW_OWNER_501', password: PASSWORD });
    expect(loginRes.status).toBe(200);
    const token = loginRes.body.data.accessToken;

    const complaints = await api().get('/api/v1/complaints').set(auth(token));
    expect(complaints.body.data.map((c) => c.title)).toContain('Parking gate broken');
    const payments = await api().get('/api/v1/payments/mine').set(auth(token));
    expect(payments.body.data.map((p) => p.collectionId.title)).toContain(
      'Old Society Maintenance',
    );
  });

  it('refuses an unknown society', async () => {
    const s = await makeSociety();
    const unknown = await api()
      .post('/api/v1/auth/register')
      .send(residentPayload(s, { societyId: '64b000000000000000000009' }));
    expect(unknown.status).toBe(400);
  });

  it('refuses an e-mail that is already registered', async () => {
    const s = await makeSociety();
    const res = await api()
      .post('/api/v1/auth/register')
      .send(residentPayload(s, { email: s.secretary.email }));
    expect(res.status).toBe(409);
  });

  it('enforces compulsory mobile and emergency contact', async () => {
    const s = await makeSociety();
    const noMobile = residentPayload(s);
    delete noMobile.mobile;
    expect((await api().post('/api/v1/auth/register').send(noMobile)).status).toBe(400);
    const noEmergency = residentPayload(s);
    delete noEmergency.emergencyContact;
    expect((await api().post('/api/v1/auth/register').send(noEmergency)).status).toBe(400);
    const badEmergency = residentPayload(s);
    badEmergency.emergencyContact.mobile = '1234';
    const res = await api().post('/api/v1/auth/register').send(badEmergency);
    expect(res.body.error.details.map((d) => d.field)).toContain('emergencyContact.mobile');
  });
});

describe('missing society handling', () => {
  it('locks users out if their society no longer exists', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    await Society.deleteOne({ _id: s.society._id });
    const viaToken = await api().get('/api/v1/members').set(auth(m.token));
    expect(viaToken.status).toBe(403);
    expect(viaToken.body.error.code).toBe('SOCIETY_NOT_FOUND');
    const relog = await api()
      .post('/api/v1/auth/login')
      .send({ login: m.user.email, password: PASSWORD });
    expect(relog.status).toBe(403);
    expect(relog.body.error.code).toBe('SOCIETY_NOT_FOUND');
  });
});
