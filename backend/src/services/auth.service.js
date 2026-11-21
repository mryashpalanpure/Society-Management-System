const env = require('../config/env');
const AppError = require('../utils/AppError');
const { DAY_MS } = require('../utils/dates');
const { hashPassword, comparePassword, DUMMY_HASH } = require('../utils/password');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  verifyOtpProof,
  newJti,
} = require('../utils/tokens');
const {
  userRepo,
  societyRepo,
  buildingRepo,
  flatRepo,
  refreshTokenRepo,
} = require('../repositories');
const notifications = require('./notification.service');
const { toPublicUser } = require('./serializers');

const BLOCKED_STATUS = {
  PENDING: ['Your account is awaiting secretary approval', 'ACCOUNT_PENDING'],
  REJECTED: ['Your registration was rejected by the secretary', 'ACCOUNT_REJECTED'],
  SUSPENDED: ['Your account is suspended', 'ACCOUNT_SUSPENDED'],
};

async function issueTokens(user) {
  const jti = newJti();
  await refreshTokenRepo.create({
    userId: user._id,
    jti,
    expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * DAY_MS),
  });
  return { accessToken: signAccessToken(user), refreshToken: signRefreshToken(user._id, jti), jti };
}

const stripJti = ({ jti, ...tokens }) => tokens;

async function registerSociety({ society, secretary }) {
  if (await userRepo.emailOrUsernameTaken(secretary.email, secretary.username)) {
    throw AppError.conflict('Email or username is already registered', 'ACCOUNT_EXISTS');
  }
  const created = await societyRepo.create({
    ...society,
    status: env.AUTO_APPROVE_SOCIETIES ? 'APPROVED' : 'PENDING',
    secretary: { name: secretary.name, email: secretary.email, mobile: secretary.mobile },
  });
  try {
    const user = await userRepo.createGlobal({
      role: 'SECRETARY',
      status: 'ACTIVE',
      societyId: created._id,
      name: secretary.name,
      email: secretary.email,
      username: secretary.username,
      mobile: secretary.mobile,
      passwordHash: await hashPassword(secretary.password),
    });
    return { society: created, secretary: toPublicUser(user) };
  } catch (err) {
    await societyRepo.deleteById(created._id); // compensate: no orphan society
    throw err;
  }
}

function resolveMobileVerification(payload) {
  if (!payload.otpToken) {
    if (env.OTP_REQUIRED)
      throw AppError.badRequest('Mobile OTP verification is required', undefined, 'OTP_REQUIRED');
    return false;
  }
  try {
    return verifyOtpProof(payload.otpToken).mobile === payload.mobile;
  } catch {
    throw AppError.badRequest(
      'OTP verification expired, please verify again',
      undefined,
      'OTP_INVALID',
    );
  }
}

async function registerResident(payload) {
  const mobileVerified = resolveMobileVerification(payload);
  const { societyId, buildingId, flatId } = payload;

  const society = await societyRepo.findById(societyId);
  if (!society || society.status !== 'APPROVED')
    throw AppError.badRequest('Society not found or not approved yet');

  const [building, flat] = await Promise.all([
    buildingRepo.findById(societyId, buildingId),
    flatRepo.findOne(societyId, { _id: flatId, buildingId }),
  ]);
  if (!building || !flat) throw AppError.badRequest('Invalid building or flat selection');

  if (
    await userRepo.exists(societyId, {
      flatId,
      role: 'MEMBER',
      status: { $in: ['PENDING', 'ACTIVE'] },
    })
  ) {
    throw AppError.conflict('This flat already has a registered resident', 'FLAT_TAKEN');
  }
  if (await userRepo.emailOrUsernameTaken(payload.email)) {
    throw AppError.conflict('Email is already registered', 'ACCOUNT_EXISTS');
  }

  const user = await userRepo.create(societyId, {
    role: 'MEMBER',
    status: 'PENDING',
    name: payload.name,
    email: payload.email,
    mobile: payload.mobile,
    mobileVerified,
    buildingId,
    flatId,
    family: payload.family,
    emergencyContact: payload.emergencyContact,
    passwordHash: await hashPassword(payload.password),
  });

  const secretaries = await notifications.secretariesOf(societyId);
  await notifications.fanOut(societyId, secretaries, {
    title: 'New resident awaiting approval',
    body: `${payload.name} (${building.name}-${flat.number}) has registered.`,
    type: 'MEMBER',
    refId: user._id,
  });
  return toPublicUser(user);
}

async function login({ login: identifier, password }) {
  const user = await userRepo.findByLogin(identifier);
  const valid = await comparePassword(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !valid) throw AppError.unauthorized('Invalid credentials', 'INVALID_CREDENTIALS');

  if (BLOCKED_STATUS[user.status]) throw AppError.forbidden(...BLOCKED_STATUS[user.status]);
  if (user.societyId) {
    const society = await societyRepo.findById(user.societyId);
    if (!society || society.status !== 'APPROVED') {
      throw AppError.forbidden(
        'Your society is awaiting platform approval',
        'SOCIETY_NOT_APPROVED',
      );
    }
  }
  return { user: toPublicUser(user), ...stripJti(await issueTokens(user)) };
}

/** Refresh-token rotation: every use burns the old token; reuse of a burnt token revokes the whole family. */
async function refresh(token) {
  let payload;
  try {
    payload = verifyRefreshToken(token);
  } catch {
    throw AppError.unauthorized('Invalid refresh token', 'TOKEN_INVALID');
  }
  const record = await refreshTokenRepo.findByJti(payload.jti);
  if (!record) throw AppError.unauthorized('Invalid refresh token', 'TOKEN_INVALID');
  if (record.revokedAt) {
    await refreshTokenRepo.revokeAllForUser(record.userId);
    throw AppError.unauthorized(
      'Refresh token reuse detected, please log in again',
      'TOKEN_REUSED',
    );
  }
  const user = await userRepo.findByIdGlobal(record.userId);
  if (!user || user.status !== 'ACTIVE')
    throw AppError.unauthorized('Account is not active', 'ACCOUNT_INACTIVE');

  const tokens = await issueTokens(user);
  await refreshTokenRepo.revoke(record.jti, tokens.jti);
  return stripJti(tokens);
}

async function logout(token) {
  try {
    const { jti } = verifyRefreshToken(token);
    await refreshTokenRepo.revoke(jti);
  } catch {
    /* an invalid token is already "logged out" */
  }
  return { loggedOut: true };
}

async function me(userId) {
  const user = await userRepo.findByIdGlobal(userId);
  if (!user) throw AppError.notFound('User not found');
  const result = { user: toPublicUser(user) };
  if (user.societyId) {
    const society = await societyRepo.findById(user.societyId);
    result.society = society && {
      _id: society._id,
      name: society.name,
      city: society.city,
      status: society.status,
    };
    const [building, flat] = await Promise.all([
      user.buildingId ? buildingRepo.findById(user.societyId, user.buildingId) : null,
      user.flatId ? flatRepo.findById(user.societyId, user.flatId) : null,
    ]);
    result.building = building && { _id: building._id, name: building.name };
    result.flat = flat && { _id: flat._id, number: flat.number };
  }
  return result;
}

module.exports = { registerSociety, registerResident, login, refresh, logout, me, issueTokens };
