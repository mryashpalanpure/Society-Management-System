const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

const signAccessToken = (user) =>
  jwt.sign(
    {
      sub: String(user._id),
      role: user.role,
      societyId: user.societyId ? String(user.societyId) : null,
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.ACCESS_TOKEN_TTL, algorithm: 'HS256' },
  );

const verifyAccessToken = (token) =>
  jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });

const signRefreshToken = (userId, jti) =>
  jwt.sign({ sub: String(userId), jti }, env.JWT_REFRESH_SECRET, {
    expiresIn: `${env.REFRESH_TOKEN_TTL_DAYS}d`,
    algorithm: 'HS256',
  });

const verifyRefreshToken = (token) =>
  jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] });

/** Short lived proof that a mobile number passed OTP verification. */
const signOtpProof = (mobile) =>
  jwt.sign({ mobile, purpose: 'otp' }, env.JWT_ACCESS_SECRET, {
    expiresIn: '15m',
    algorithm: 'HS256',
  });

const verifyOtpProof = (token) => {
  const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  if (payload.purpose !== 'otp') throw new Error('Wrong token purpose');
  return payload;
};

const newJti = () => crypto.randomUUID();
const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

module.exports = {
  signAccessToken,
  verifyAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  signOtpProof,
  verifyOtpProof,
  newJti,
  sha256,
};
