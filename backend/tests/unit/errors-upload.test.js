const { errorHandler, notFound } = require('../../src/middlewares/error');
const { sniffMime } = require('../../src/middlewares/upload');
const validate = require('../../src/middlewares/validate');
const { authorize } = require('../../src/middlewares/auth');
const AppError = require('../../src/utils/AppError');
const { z } = require('zod');

const mockRes = () => {
  const res = { status: jest.fn(), json: jest.fn() };
  res.status.mockReturnValue(res);
  res.json.mockReturnValue(res);
  return res;
};
const run = (err) => {
  const res = mockRes();
  errorHandler(err, { method: 'GET', originalUrl: '/x' }, res, jest.fn());
  return res;
};

describe('errorHandler', () => {
  it('AppError keeps status, code and details', () => {
    const res = run(AppError.badRequest('bad', [{ field: 'a' }], 'X'));
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      error: { code: 'X', message: 'bad', details: [{ field: 'a' }] },
    });
  });
  it.each([
    [{ code: 11000 }, 409, 'DUPLICATE'],
    [{ name: 'CastError' }, 400, 'INVALID_ID'],
    [{ name: 'ValidationError', message: 'bad' }, 400, 'VALIDATION_ERROR'],
    [{ type: 'entity.parse.failed' }, 400, 'INVALID_JSON'],
    [{ type: 'entity.too.large' }, 413, 'PAYLOAD_TOO_LARGE'],
  ])('maps %j', (err, status, code) => {
    const res = run(err);
    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.json.mock.calls[0][0].error.code).toBe(code);
  });
  it('unknown errors become a 500 and are not swallowed silently', () => {
    const res = run(new Error('boom'));
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json.mock.calls[0][0].error.code).toBe('INTERNAL_ERROR');
  });
  it('notFound forwards a 404', () => {
    const next = jest.fn();
    notFound({ method: 'GET', originalUrl: '/q' }, {}, next);
    expect(next.mock.calls[0][0].statusCode).toBe(404);
  });
});

describe('validate middleware', () => {
  it('replaces the request part with parsed data or forwards a 400', () => {
    const mw = validate({ body: z.object({ n: z.coerce.number() }), query: z.object({}).strict() });
    const req = { body: { n: '5' }, query: {} };
    const next = jest.fn();
    mw(req, {}, next);
    expect(req.body.n).toBe(5);
    expect(next).toHaveBeenCalledWith();
    const bad = { body: { n: 'x' }, query: {} };
    const next2 = jest.fn();
    mw(bad, {}, next2);
    expect(next2.mock.calls[0][0].code).toBe('VALIDATION_ERROR');
    mw({ query: {} }, {}, jest.fn()); // missing body handled as {}
  });
});

describe('authorize', () => {
  it('allows listed roles only', () => {
    const next = jest.fn();
    authorize('SECRETARY')({ user: { role: 'SECRETARY' } }, {}, next);
    expect(next).toHaveBeenCalledWith();
    const denied = jest.fn();
    authorize('SECRETARY')({ user: { role: 'MEMBER' } }, {}, denied);
    expect(denied.mock.calls[0][0].statusCode).toBe(403);
    const anon = jest.fn();
    authorize('SECRETARY')({}, {}, anon);
    expect(anon.mock.calls[0][0].statusCode).toBe(403);
  });
});

describe('sniffMime (magic numbers)', () => {
  const pad = (b) => Buffer.concat([Buffer.from(b), Buffer.alloc(16)]);
  it('recognises supported types', () => {
    expect(sniffMime(pad([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffMime(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('image/png');
    expect(
      sniffMime(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 ')])),
    ).toBe('image/webp');
    expect(sniffMime(pad(Buffer.from('%PDF-1.7')))).toBe('application/pdf');
  });
  it('rejects everything else', () => {
    expect(sniffMime(pad(Buffer.from('<html>')))).toBeNull();
    expect(sniffMime(pad(Buffer.from('GIF89a')))).toBeNull();
    expect(sniffMime(Buffer.from('tiny'))).toBeNull();
    expect(sniffMime(null)).toBeNull();
    expect(
      sniffMime(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt ')])),
    ).toBeNull();
  });
});
