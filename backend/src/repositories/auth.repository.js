const { RefreshToken } = require('../models');

/** Auth artefacts (refresh tokens) belong to users, not to a tenant. */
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

module.exports = { refreshTokenRepo };
