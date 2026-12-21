const AppError = require('../utils/AppError');
const { userRepo } = require('../repositories');
const { parsePagination, pageMeta } = require('../utils/pagination');

const POPULATE = [
  { path: 'buildingId', select: 'name' },
  { path: 'flatId', select: 'number' },
];
const MEMBER_VIEW_FIELDS = 'name buildingId flatId';

/** Flattens populated refs into plain labels for the UI. */
function shape(user) {
  const { buildingId, flatId, ...rest } = user;
  return { ...rest, building: buildingId?.name || null, flat: flatId?.number || null };
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildFilter(ctx, query) {
  const filter = { role: 'MEMBER' };
  if (ctx.user.role === 'MEMBER') {
    // Members only see ACTIVE neighbours of their OWN building.
    filter.status = 'ACTIVE';
    filter.buildingId = ctx.user.buildingId;
    return filter;
  }
  if (query.status) filter.status = query.status;
  if (query.buildingId) filter.buildingId = query.buildingId;
  if (query.q) {
    const rx = { $regex: escapeRegex(query.q), $options: 'i' };
    filter.$or = [{ name: rx }, { email: rx }, { mobile: rx }];
  }
  return filter;
}

async function list(ctx, query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = buildFilter(ctx, query);
  const select = ctx.user.role === 'MEMBER' ? MEMBER_VIEW_FIELDS : undefined; // limited projection for members
  const [users, total] = await Promise.all([
    userRepo.find(ctx.societyId, filter, {
      sort: { name: 1 },
      skip,
      limit,
      populate: POPULATE,
      select,
    }),
    userRepo.count(ctx.societyId, filter),
  ]);
  return { items: users.map(shape), meta: pageMeta(total, page, limit) };
}

async function getById(ctx, id) {
  const user = await userRepo.findById(ctx.societyId, id, { populate: POPULATE });
  if (!user || user.role !== 'MEMBER') throw AppError.notFound('Member not found');
  return shape(user);
}

async function updateOwnProfile(ctx, body) {
  const current = await userRepo.findByIdOrFail(ctx.societyId, ctx.user.id, 'User');
  const set = {};
  if (body.mobile) {
    set.mobile = body.mobile;
    if (body.mobile !== current.mobile) set.mobileVerified = false;
  }
  if (body.family) set.family = body.family;
  if (body.emergencyContact) set.emergencyContact = body.emergencyContact;
  return userRepo.updateById(ctx.societyId, ctx.user.id, { $set: set });
}

module.exports = { list, getById, updateOwnProfile, shape };
