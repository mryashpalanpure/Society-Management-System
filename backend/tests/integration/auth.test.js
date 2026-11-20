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
const { sendSms } = require('../../src/utils/sms');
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
  it('registers a PENDING society with its secretary and never leaks the password hash', async () => {
    const res = await api().post('/api/v1/auth/register-society').send(societyBody());
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.society.status).toBe('PENDING');
    expect(res.body.data.secretary.role).toBe('SECRETARY');
    expect(res.body.data.secretary.passwordHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
  });

  it('blocks secretary login until the platform admin approves the society', async () => {
    const body = societyBody();
    await api().post('/api/v1/auth/register-society').send(body);
    const res = await api()
      .post('/api/v1/auth/login')
      .send({ login: body.secretary.username, password: PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('SOCIETY_NOT_APPROVED');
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

  it.each([
    ['PENDING', 'ACCOUNT_PENDING'],
    ['REJECTED', 'ACCOUNT_REJECTED'],
    ['SUSPENDED', 'ACCOUNT_SUSPENDED'],
  ])('refuses a %s member', async (status, code) => {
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

describe('mobile OTP', () => {
  it('sends, verifies and returns a proof token; code is single use', async () => {
    const send = await api().post('/api/v1/auth/otp/send').send({ mobile: '9876500001' });
    expect(send.status).toBe(200);
    expect(send.body.data.devOtp).toMatch(/^\d{6}$/);
    expect(sendSms).toHaveBeenCalledTimes(1);

    const wrong = await api()
      .post('/api/v1/auth/otp/verify')
      .send({
        mobile: '9876500001',
        code: '000000' === send.body.data.devOtp ? '111111' : '000000',
      });
    expect(wrong.status).toBe(400);
    expect(wrong.body.error.code).toBe('OTP_INVALID');

    const good = await api()
      .post('/api/v1/auth/otp/verify')
      .send({ mobile: '9876500001', code: send.body.data.devOtp });
    expect(good.status).toBe(200);
    expect(good.body.data.otpToken).toBeTruthy();

    const reuse = await api()
      .post('/api/v1/auth/otp/verify')
      .send({ mobile: '9876500001', code: send.body.data.devOtp });
    expect(reuse.status).toBe(400);
  });

  it('enforces a resend cool-down and locks after 5 wrong attempts', async () => {
    await api().post('/api/v1/auth/otp/send').send({ mobile: '9876500002' });
    const again = await api().post('/api/v1/auth/otp/send').send({ mobile: '9876500002' });
    expect(again.status).toBe(429);
    expect(again.body.error.code).toBe('OTP_COOLDOWN');

    for (let i = 0; i < 5; i += 1) {
      await api().post('/api/v1/auth/otp/verify').send({ mobile: '9876500002', code: '123456' });
    }
    const locked = await api()
      .post('/api/v1/auth/otp/verify')
      .send({ mobile: '9876500002', code: '123456' });
    expect(locked.body.error.code).toBe('OTP_LOCKED');
  });

  it('validates input and handles "not requested"', async () => {
    expect((await api().post('/api/v1/auth/otp/send').send({ mobile: '123' })).status).toBe(400);
    expect(
      (await api().post('/api/v1/auth/otp/verify').send({ mobile: '9876500003', code: '123456' }))
        .body.error.code,
    ).toBe('OTP_INVALID');
    expect(
      (await api().post('/api/v1/auth/otp/verify').send({ mobile: '9876500003', code: '12' }))
        .status,
    ).toBe(400);
  });
});

describe('POST /auth/register (resident)', () => {
  it('creates a PENDING resident, marks verified mobile, and notifies the secretary', async () => {
    const s = await makeSociety();
    const payload = residentPayload(s);
    const otp = await api().post('/api/v1/auth/otp/send').send({ mobile: payload.mobile });
    const proof = await api()
      .post('/api/v1/auth/otp/verify')
      .send({ mobile: payload.mobile, code: otp.body.data.devOtp });

    const res = await api()
      .post('/api/v1/auth/register')
      .send({ ...payload, otpToken: proof.body.data.otpToken });
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('PENDING');
    expect(res.body.data.role).toBe('MEMBER');
    expect(res.body.data.mobileVerified).toBe(true);
    expect(res.body.data.passwordHash).toBeUndefined();

    expect(
      await Notification.countDocuments({ societyId: s.society._id, userId: s.secretary._id }),
    ).toBe(1);
    expect(sendMail).toHaveBeenCalledWith(expect.objectContaining({ to: s.secretary.email }));
  });

  it('does not mark the mobile verified if the OTP proof belongs to another number', async () => {
    const s = await makeSociety();
    const payload = residentPayload(s);
    await api().post('/api/v1/auth/otp/send').send({ mobile: '9000000099' });
    const otpRec = await require('../../src/models').Otp.findOne({ mobile: '9000000099' });
    expect(otpRec).toBeTruthy();
    const proof = require('../../src/utils/tokens').signOtpProof('9000000099');
    const res = await api()
      .post('/api/v1/auth/register')
      .send({ ...payload, otpToken: proof });
    expect(res.status).toBe(201);
    expect(res.body.data.mobileVerified).toBe(false);
  });

  it('rejects an invalid OTP proof', async () => {
    const s = await makeSociety();
    const res = await api()
      .post('/api/v1/auth/register')
      .send({ ...residentPayload(s), otpToken: 'garbage' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('OTP_INVALID');
  });

  it('allows login only after the secretary approves', async () => {
    const s = await makeSociety();
    const payload = residentPayload(s);
    const reg = await api().post('/api/v1/auth/register').send(payload);
    const before = await api()
      .post('/api/v1/auth/login')
      .send({ login: payload.email, password: PASSWORD });
    expect(before.body.error.code).toBe('ACCOUNT_PENDING');

    const review = await api()
      .patch(`/api/v1/members/${reg.body.data._id}/review`)
      .set(auth(s.token))
      .send({ decision: 'APPROVE' });
    expect(review.status).toBe(200);
    const after = await api()
      .post('/api/v1/auth/login')
      .send({ login: payload.email, password: PASSWORD });
    expect(after.status).toBe(200);
  });

  it('refuses a flat that already has a resident, but frees it after a rejection', async () => {
    const s = await makeSociety();
    const first = await api().post('/api/v1/auth/register').send(residentPayload(s));
    const dup = await api().post('/api/v1/auth/register').send(residentPayload(s));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('FLAT_TAKEN');

    await api()
      .patch(`/api/v1/members/${first.body.data._id}/review`)
      .set(auth(s.token))
      .send({ decision: 'REJECT', reason: 'Not a resident' });
    const retry = await api().post('/api/v1/auth/register').send(residentPayload(s));
    expect(retry.status).toBe(201);
  });

  it('refuses a flat that does not belong to the chosen building', async () => {
    const s = await makeSociety();
    const res = await api()
      .post('/api/v1/auth/register')
      .send(residentPayload(s, { flatId: String(s.flats.A2[0]._id) }));
    expect(res.status).toBe(400);
  });

  it('refuses an unapproved or unknown society', async () => {
    const pending = await makeSociety({ status: 'PENDING' });
    expect((await api().post('/api/v1/auth/register').send(residentPayload(pending))).status).toBe(
      400,
    );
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

describe('society status effects', () => {
  it('a society rejected after the fact locks everyone out', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    await Society.updateOne({ _id: s.society._id }, { status: 'REJECTED' });
    const viaToken = await api().get('/api/v1/members').set(auth(m.token));
    expect(viaToken.status).toBe(403);
    expect(viaToken.body.error.code).toBe('SOCIETY_NOT_APPROVED');
    const relog = await api()
      .post('/api/v1/auth/login')
      .send({ login: m.user.email, password: PASSWORD });
    expect(relog.body.error.code).toBe('SOCIETY_NOT_APPROVED');
  });
});
