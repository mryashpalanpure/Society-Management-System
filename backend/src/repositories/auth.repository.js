const { RefreshToken, Otp } = require('../models');

/** Auth artefacts (refresh tokens, OTPs) belong to users, not to a tenant. */
const refreshTokenRepo = {
  create: (data) => RefreshToken.create(data),
  findByJti: (jti) => RefreshToken.findOne({ jti }).lean(),
  revoke: (jti, replacedBy) =>
    RefreshToken.updateOne(
      { jti, revokedAt: { $exists: false } },
      { revokedAt: new Date(), replacedBy },
    ),
  revokeAllForUser: (userId) =>
    RefreshToken.updateMany({ userId, revokedAt: { $exists: false } }, { revokedAt: new Date() }),
  countActive: (userId) => RefreshToken.countDocuments({ userId, revokedAt: { $exists: false } }),
};

const otpRepo = {
  find: (mobile) => Otp.findOne({ mobile }).lean(),
  replace: async (mobile, codeHash, expiresAt) => {
    await Otp.deleteMany({ mobile });
    return Otp.create({ mobile, codeHash, expiresAt });
  },
  addAttempt: (id) => Otp.updateOne({ _id: id }, { $inc: { attempts: 1 } }),
  remove: (mobile) => Otp.deleteMany({ mobile }),
};

module.exports = { refreshTokenRepo, otpRepo };
