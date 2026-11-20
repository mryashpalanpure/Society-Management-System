const { notificationRepo, pushRepo, userRepo } = require('../repositories');
const { sendMail } = require('../utils/mailer');
const { sendPush } = require('../utils/push');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const { parsePagination, pageMeta } = require('../utils/pagination');

/** Active residents of the given buildings (empty list => whole society). */
async function recipientsForBuildings(societyId, buildingIds = []) {
  const filter = { role: 'MEMBER', status: 'ACTIVE' };
  if (buildingIds.length) filter.buildingId = { $in: buildingIds };
  return userRepo.find(societyId, filter, { select: 'name email buildingId flatId' });
}

const secretariesOf = (societyId) =>
  userRepo.find(societyId, { role: 'SECRETARY', status: 'ACTIVE' }, { select: 'name email' });

async function pushToUsers(societyId, userIds, payload) {
  if (!userIds.length) return 0;
  const subs = await pushRepo.find(societyId, { userId: { $in: userIds } });
  const results = await Promise.all(
    subs.map(async (sub) => {
      const outcome = await sendPush(sub, payload);
      if (outcome === 'gone') await pushRepo.deleteById(societyId, sub._id);
      return outcome;
    }),
  );
  return results.filter((r) => r === 'sent').length;
}

/**
 * Notification fan-out: in-app row + email + web-push for every recipient.
 * Email/push use allSettled semantics so one bad address never blocks the others.
 */
async function fanOut(societyId, users, { title, body, type, refId }) {
  if (!users.length) return { inApp: 0, emailed: 0, pushed: 0 };

  await notificationRepo.createMany(
    societyId,
    users.map((u) => ({ userId: u._id, type, title, body, refId })),
  );

  const mailResults = await Promise.allSettled(
    users.map((u) =>
      sendMail({ to: u.email, subject: `[SocietyHub] ${title}`, text: body || title }),
    ),
  );
  const emailed = mailResults.filter((r) => r.status === 'fulfilled' && r.value === true).length;
  const pushed = await pushToUsers(
    societyId,
    users.map((u) => u._id),
    { title, body, type, refId: refId ? String(refId) : undefined },
  );
  return { inApp: users.length, emailed, pushed };
}

async function list(ctx, query) {
  const { page, limit, skip } = parsePagination(query);
  const filter = { userId: ctx.user.id };
  if (query.unread === 'true') filter.readAt = null;
  const [items, total, unread] = await Promise.all([
    notificationRepo.find(ctx.societyId, filter, { sort: { createdAt: -1 }, skip, limit }),
    notificationRepo.count(ctx.societyId, filter),
    notificationRepo.count(ctx.societyId, { userId: ctx.user.id, readAt: null }),
  ]);
  return { items, unread, meta: pageMeta(total, page, limit) };
}

async function markRead(ctx, id) {
  const own = await notificationRepo.findOne(ctx.societyId, { _id: id, userId: ctx.user.id });
  if (!own) throw AppError.notFound('Notification not found');
  return notificationRepo.updateById(ctx.societyId, own._id, { $set: { readAt: new Date() } });
}

async function markAllRead(ctx) {
  const modified = await notificationRepo.updateMany(
    ctx.societyId,
    { userId: ctx.user.id, readAt: null },
    { $set: { readAt: new Date() } },
  );
  return { modified };
}

async function subscribePush(ctx, { endpoint, keys }) {
  await pushRepo.deleteMany(ctx.societyId, { endpoint });
  await pushRepo.create(ctx.societyId, { userId: ctx.user.id, endpoint, keys });
  return { subscribed: true };
}

async function unsubscribePush(ctx, endpoint) {
  await pushRepo.deleteMany(ctx.societyId, { userId: ctx.user.id, endpoint });
  return { subscribed: false };
}

const vapidPublicKey = () => ({ publicKey: env.VAPID_PUBLIC_KEY || null });

module.exports = {
  recipientsForBuildings,
  secretariesOf,
  fanOut,
  list,
  markRead,
  markAllRead,
  subscribePush,
  unsubscribePush,
  vapidPublicKey,
};
