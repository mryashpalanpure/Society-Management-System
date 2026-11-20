const { announcementRepo } = require('../repositories');
const { parsePagination, pageMeta } = require('../utils/pagination');
const audit = require('./audit.service');
const notifications = require('./notification.service');
const { assertBuildings } = require('./building.service');

async function create(ctx, body) {
  const buildingIds = await assertBuildings(ctx.societyId, body.buildingIds);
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
  const filter =
    ctx.user.role === 'MEMBER'
      ? { $or: [{ buildingIds: { $size: 0 } }, { buildingIds: ctx.user.buildingId }] }
      : {};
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
