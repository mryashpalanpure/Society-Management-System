const { announcementRepo, buildingRepo } = require('../repositories');
const { toId } = require('../repositories/tenant.repository');
const { parsePagination, pageMeta } = require('../utils/pagination');
const audit = require('./audit.service');
const notifications = require('./notification.service');
const { normalizeWholeSocietyBuildingIds, appliesToBuilding } = require('./building.service');

async function create(ctx, body) {
  const buildingIds = await normalizeWholeSocietyBuildingIds(ctx.societyId, body.buildingIds);
  const announcement = await announcementRepo.create(ctx.societyId, {
    ...body,
    buildingIds,
    createdBy: ctx.user.id,
  });
  await audit.record(ctx, 'ANNOUNCEMENT_POSTED', 'Announcement', announcement._id, {
    title: announcement.title,
    buildings: buildingIds.length,
  });

  // Fan-out to every targeted active resident: in-app + email + web push.
  const recipients = await notifications.recipientsForBuildings(ctx.societyId, buildingIds);
  const delivery = await notifications.fanOut(ctx.societyId, recipients, {
    title: announcement.title,
    body: announcement.body.slice(0, 300),
    type: 'ANNOUNCEMENT',
    refId: announcement._id,
  });
  return { ...announcement, delivery };
}

async function list(ctx, query) {
  const { page, limit, skip } = parsePagination(query);
  let filter = {};
  if (ctx.user.role === 'MEMBER') {
    const or = [
      { buildingIds: { $exists: false } },
      { buildingIds: null },
      { buildingIds: { $size: 0 } },
    ];
    if (ctx.user.buildingId) {
      const targetId = toId(ctx.user.buildingId);
      or.push({ buildingIds: targetId });
      // Include legacy docs created when all then-existing buildings were checked before this building existed.
      const [buildings, targeted] = await Promise.all([
        buildingRepo.find(ctx.societyId, {}, { select: 'createdAt' }),
        announcementRepo.find(
          ctx.societyId,
          { 'buildingIds.0': { $exists: true }, buildingIds: { $ne: targetId } },
          { select: 'buildingIds createdAt' },
        ),
      ]);
      const targetBuilding = buildings.find((b) => String(b._id) === String(ctx.user.buildingId));
      const retroactiveIds = targeted
        .filter((doc) => appliesToBuilding(doc, buildings, targetBuilding))
        .map((doc) => doc._id);
      if (retroactiveIds.length) or.push({ _id: { $in: retroactiveIds } });
    }
    filter = { $or: or };
  }
  const [items, total] = await Promise.all([
    announcementRepo.find(ctx.societyId, filter, {
      sort: { createdAt: -1 },
      skip,
      limit,
      populate: [{ path: 'buildingIds', select: 'name' }],
    }),
    announcementRepo.count(ctx.societyId, filter),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

module.exports = { create, list };
