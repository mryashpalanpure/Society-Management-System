const env = require('../config/env');
const AppError = require('../utils/AppError');
const { DAY_MS } = require('../utils/dates');
const { hashPassword, comparePassword, DUMMY_HASH } = require('../utils/password');
const {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  newJti,
} = require('../utils/tokens');
const {
  userRepo,
  societyRepo,
  buildingRepo,
  flatRepo,
  refreshTokenRepo,
} = require('../repositories');
const { findOrCreateBuilding, findOrCreateFlat } = require('./building.service');
const { ensureFlatPayments } = require('./collection.service');
const notifications = require('./notification.service');
const { toPublicUser } = require('./serializers');

const BLOCKED_STATUS = {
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

async function registerResident(payload) {
  const { societyId, buildingName, flatNumber } = payload;

  const society = await societyRepo.findById(societyId);
  if (!society) throw AppError.badRequest('Society not found');

  if (await userRepo.emailOrUsernameTaken(payload.email, payload.username)) {
    throw AppError.conflict('Email or username is already registered', 'ACCOUNT_EXISTS');
  }

  const building = await findOrCreateBuilding(societyId, buildingName);
  const flat = await findOrCreateFlat(societyId, building._id, flatNumber);

  if (
    await userRepo.exists(societyId, {
      flatId: flat._id,
      role: 'MEMBER',
      status: { $in: ['PENDING', 'ACTIVE'] },
    })
  ) {
    throw AppError.conflict('This flat already has a registered resident', 'FLAT_TAKEN');
  }

  const user = await userRepo.create(societyId, {
    role: 'MEMBER',
    status: 'ACTIVE',
    name: payload.name,
    email: payload.email,
    username: payload.username,
    mobile: payload.mobile,
    buildingId: building._id,
    flatId: flat._id,
    family: payload.family,
    emergencyContact: payload.emergencyContact,
    passwordHash: await hashPassword(payload.password),
  });

  await ensureFlatPayments(societyId, building._id, flat._id);

  const secretaries = await notifications.secretariesOf(societyId);
  await notifications.fanOut(societyId, secretaries, {
    title: 'New resident registered',
    body: `${payload.name} (${building.name}-${flat.number}) has joined the society.`,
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
    if (!society) {
      throw AppError.forbidden('Society not found', 'SOCIETY_NOT_FOUND');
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
