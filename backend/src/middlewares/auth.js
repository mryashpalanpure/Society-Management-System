const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { verifyAccessToken } = require('../utils/tokens');
const { userRepo, societyRepo } = require('../repositories');

/** Verifies the bearer token, then re-loads the user so role/status changes apply immediately. */
const authenticate = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw AppError.unauthorized();

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch (err) {
    throw AppError.unauthorized(
      err.name === 'TokenExpiredError' ? 'Access token expired' : 'Invalid access token',
      err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID',
    );
  }

  const user = await userRepo.findByIdGlobal(payload.sub);
  if (!user || user.status !== 'ACTIVE')
    throw AppError.unauthorized('Account is not active', 'ACCOUNT_INACTIVE');

  // Tenant identity comes from the database record, never from client input or token claims.
  req.user = {
    id: String(user._id),
    role: user.role,
    name: user.name,
    email: user.email,
    societyId: user.societyId ? String(user.societyId) : null,
    buildingId: user.buildingId ? String(user.buildingId) : null,
    flatId: user.flatId ? String(user.flatId) : null,
  };
  next();
});

/** Role-based access control. */
const authorize =
  (...roles) =>
  (req, _res, next) =>
    roles.includes(req.user?.role) ? next() : next(AppError.forbidden());

/** Tenant gate: the caller must belong to a society that the platform admin has approved. */
const requireTenant = asyncHandler(async (req, _res, next) => {
  if (!req.user.societyId) throw AppError.forbidden('This action needs a society account');
  const society = await societyRepo.findById(req.user.societyId);
  if (!society || society.status !== 'APPROVED') {
    throw AppError.forbidden('Your society is not approved yet', 'SOCIETY_NOT_APPROVED');
  }
  req.society = society;
  next();
});

const tenantAuth = [authenticate, requireTenant];

module.exports = { authenticate, authorize, requireTenant, tenantAuth };
