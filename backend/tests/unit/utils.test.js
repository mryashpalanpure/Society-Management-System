const { toCsv, escapeCell } = require('../../src/utils/csv');
const { parsePagination, pageMeta } = require('../../src/utils/pagination');
const { monthRange, currentMonth, addDays, daysBetween } = require('../../src/utils/dates');
const { PASSWORD_REGEX, hashPassword, comparePassword } = require('../../src/utils/password');
const tokens = require('../../src/utils/tokens');
const AppError = require('../../src/utils/AppError');
const { ok, created, fail } = require('../../src/utils/response');
const { toPublicUser, idOf } = require('../../src/services/serializers');

describe('csv', () => {
  it('escapes quotes, commas and newlines', () => {
    expect(escapeCell('a,b')).toBe('"a,b"');
    expect(escapeCell('say "hi"')).toBe('"say ""hi"""');
    expect(escapeCell('line1\nline2')).toBe('"line1\nline2"');
  });
  it('neutralises spreadsheet formula injection', () => {
    expect(escapeCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(escapeCell('+1')).toBe("'+1");
    expect(escapeCell('@cmd')).toBe("'@cmd");
  });
  it('handles null, numbers and dates', () => {
    expect(escapeCell(null)).toBe('');
    expect(escapeCell(undefined)).toBe('');
    expect(escapeCell(-5)).toBe('-5'); // numbers are not formulas
    expect(escapeCell(new Date('2026-01-02T00:00:00Z'))).toBe('2026-01-02T00:00:00.000Z');
  });
  it('builds header + rows', () => {
    const csv = toCsv(
      [{ a: 1, b: 'x' }],
      [
        { header: 'A', value: (r) => r.a },
        { header: 'B', value: (r) => r.b },
      ],
    );
    expect(csv).toBe('A,B\n1,x');
    expect(toCsv([], [{ header: 'A', value: () => 1 }])).toBe('A');
  });
});

describe('pagination', () => {
  it('defaults and clamps', () => {
    expect(parsePagination({})).toEqual({ page: 1, limit: 20, skip: 0 });
    expect(parsePagination({ page: '3', limit: '10' })).toEqual({ page: 3, limit: 10, skip: 20 });
    expect(parsePagination({ page: '-4', limit: '9999' })).toEqual({
      page: 1,
      limit: 100,
      skip: 0,
    });
    expect(parsePagination({ page: 'abc', limit: '0' }).limit).toBe(20);
    expect(parsePagination().page).toBe(1);
  });
  it('computes page meta', () => {
    expect(pageMeta(45, 2, 20)).toEqual({ total: 45, page: 2, limit: 20, totalPages: 3 });
    expect(pageMeta(0, 1, 20).totalPages).toBe(1);
  });
});

describe('dates', () => {
  it('parses a month range', () => {
    const r = monthRange('2026-02');
    expect(r.start.toISOString()).toBe('2026-02-01T00:00:00.000Z');
    expect(r.end.toISOString()).toBe('2026-03-01T00:00:00.000Z');
    expect(monthRange('2026-12').end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });
  it.each(['2026-13', '2026-00', '26-01', '', undefined, 'abcd-ef'])('rejects %p', (v) => {
    expect(monthRange(v)).toBeNull();
  });
  it('helpers', () => {
    expect(currentMonth(new Date('2026-05-20T10:00:00Z'))).toBe('2026-05');
    expect(addDays(new Date('2026-01-01T00:00:00Z'), 2).toISOString()).toBe(
      '2026-01-03T00:00:00.000Z',
    );
    expect(daysBetween(new Date('2026-01-01'), new Date('2026-01-04'))).toBe(3);
  });
});

describe('password', () => {
  it.each([
    ['Passw0rd!x', true],
    ['short1!A', true],
    ['alllowercase1!', false],
    ['ALLUPPERCASE1!', false],
    ['NoDigits!!!', false],
    ['NoSpecial123A', false],
    ['Aa1!', false],
    [`Aa1!${'x'.repeat(61)}`, false],
  ])('policy for %s -> %s', (pwd, valid) => {
    expect(PASSWORD_REGEX.test(pwd)).toBe(valid);
  });
  it('hashes and compares', async () => {
    const hash = await hashPassword('Passw0rd!x');
    expect(hash).not.toContain('Passw0rd');
    expect(await comparePassword('Passw0rd!x', hash)).toBe(true);
    expect(await comparePassword('wrong', hash)).toBe(false);
  });
});

describe('tokens', () => {
  const user = {
    _id: '64b000000000000000000001',
    role: 'MEMBER',
    societyId: '64b000000000000000000002',
  };
  it('access token round-trip', () => {
    const payload = tokens.verifyAccessToken(tokens.signAccessToken(user));
    expect(payload).toMatchObject({ sub: user._id, role: 'MEMBER', societyId: user.societyId });
    expect(
      tokens.verifyAccessToken(tokens.signAccessToken({ ...user, societyId: undefined })).societyId,
    ).toBeNull();
  });
  it('refresh token cannot be used as an access token', () => {
    const refresh = tokens.signRefreshToken(user._id, tokens.newJti());
    expect(() => tokens.verifyAccessToken(refresh)).toThrow();
    expect(tokens.verifyRefreshToken(refresh).sub).toBe(user._id);
  });
  it('otp proof has a purpose', () => {
    expect(tokens.verifyOtpProof(tokens.signOtpProof('9876543210')).mobile).toBe('9876543210');
    expect(() => tokens.verifyOtpProof(tokens.signAccessToken(user))).toThrow();
  });
  it('sha256 is deterministic', () => {
    expect(tokens.sha256('a')).toBe(tokens.sha256('a'));
    expect(tokens.sha256('a')).toHaveLength(64);
  });
});

describe('AppError + response + serializers', () => {
  it('factories set status and code', () => {
    expect(AppError.badRequest('x').statusCode).toBe(400);
    expect(AppError.unauthorized().statusCode).toBe(401);
    expect(AppError.forbidden().code).toBe('FORBIDDEN');
    expect(AppError.notFound().statusCode).toBe(404);
    expect(AppError.conflict('dup').statusCode).toBe(409);
  });
  it('envelopes', () => {
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    ok(res, { a: 1 }, { page: 1 });
    expect(res.json).toHaveBeenCalledWith({ success: true, data: { a: 1 }, meta: { page: 1 } });
    created(res, 1);
    expect(res.status).toHaveBeenLastCalledWith(201);
    fail(res, 400, 'X', 'msg', [1]);
    expect(res.json).toHaveBeenLastCalledWith({
      success: false,
      error: { code: 'X', message: 'msg', details: [1] },
    });
  });
  it('toPublicUser strips secrets', () => {
    expect(toPublicUser({ name: 'a', passwordHash: 'h', __v: 1 })).toEqual({ name: 'a' });
    expect(toPublicUser({ toObject: () => ({ name: 'b', passwordHash: 'h' }) })).toEqual({
      name: 'b',
    });
    expect(toPublicUser(null)).toBeNull();
    expect(idOf({ _id: 5 })).toBe('5');
    expect(idOf(7)).toBe('7');
    expect(idOf(null)).toBeNull();
  });
});
