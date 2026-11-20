const { emergencyRepo } = require('../repositories');
const AppError = require('../utils/AppError');
const audit = require('./audit.service');
const { assertBuildings } = require('./building.service');

/** Society-wide numbers (no building) + numbers of the chosen/own building. */
async function list(ctx, { buildingId } = {}) {
  const target = ctx.user.role === 'MEMBER' ? ctx.user.buildingId : buildingId;
  const filter = target
    ? { $or: [{ buildingId: { $exists: false } }, { buildingId: target }] }
    : {};
  return emergencyRepo.find(ctx.societyId, filter, {
    sort: { category: 1, title: 1 },
    populate: [{ path: 'buildingId', select: 'name' }],
  });
}

async function create(ctx, body) {
  await assertBuildings(ctx.societyId, body.buildingId ? [body.buildingId] : []);
  const item = await emergencyRepo.create(ctx.societyId, { ...body, createdBy: ctx.user.id });
  await audit.record(ctx, 'EMERGENCY_CONTACT_ADDED', 'EmergencyService', item._id, {
    title: item.title,
  });
  return item;
}

async function remove(ctx, id) {
  const removed = await emergencyRepo.deleteById(ctx.societyId, id);
  if (!removed) throw AppError.notFound('Emergency contact not found');
  await audit.record(ctx, 'EMERGENCY_CONTACT_REMOVED', 'EmergencyService', removed._id, {
    title: removed.title,
  });
  return { deleted: true };
}

module.exports = { list, create, remove };
