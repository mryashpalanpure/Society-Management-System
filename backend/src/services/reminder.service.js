const env = require('../config/env');
const logger = require('../utils/logger');
const { addDays } = require('../utils/dates');
const { societyRepo, paymentRepo, userRepo } = require('../repositories');
const notifications = require('./notification.service');
const { idOf } = require('./serializers');

/** PENDING payments whose due date has passed become OVERDUE. */
const markOverdue = (societyId, now) =>
  paymentRepo.updateMany(
    societyId,
    { status: 'PENDING', dueDate: { $lt: now } },
    { $set: { status: 'OVERDUE' } },
  );

/** Payments that deserve a reminder now: due within DUE_SOON_DAYS (or already late) and not reminded recently. */
async function findReminderTargets(societyId, now) {
  const dueBefore = addDays(now, env.DUE_SOON_DAYS);
  const remindedBefore = addDays(now, -env.REMINDER_INTERVAL_DAYS);
  return paymentRepo.find(societyId, {
    status: { $in: ['PENDING', 'OVERDUE', 'REJECTED'] },
    dueDate: { $lte: dueBefore },
    $or: [{ lastRemindedAt: null }, { lastRemindedAt: { $lte: remindedBefore } }],
  });
}

function groupByFlat(payments) {
  const groups = new Map();
  payments.forEach((p) => {
    const key = idOf(p.flatId);
    groups.set(key, [...(groups.get(key) || []), p]);
  });
  return groups;
}

async function sendReminders(societyId, now) {
  const payments = await findReminderTargets(societyId, now);
  if (!payments.length) return 0;
  const groups = groupByFlat(payments);
  const residents = await userRepo.find(
    societyId,
    { role: 'MEMBER', status: 'ACTIVE', flatId: { $in: [...groups.keys()] } },
    { select: 'name email flatId' },
  );

  let sent = 0;
  for (const resident of residents) {
    const items = groups.get(String(resident.flatId)) || [];
    const late = items.some((p) => p.status === 'OVERDUE' || new Date(p.dueDate) < now);
    const amount = items.reduce((s, p) => s + p.amount, 0);

    await notifications.fanOut(societyId, [resident], {
      title: late ? 'Payment overdue' : 'Payment due soon',
      body: `${items.length} payment(s) totalling Rs. ${amount} need your attention.`,
      type: 'REMINDER',
    });
    sent += 1;
  }
  await paymentRepo.updateMany(
    societyId,
    { _id: { $in: payments.map((p) => p._id) } },
    { $set: { lastRemindedAt: now } },
  );
  return sent;
}

/** Daily job body: runs per society so every query stays tenant-scoped. */
async function runDailySweep(now = new Date()) {
  const societies = await societyRepo.find({ status: 'APPROVED' });
  const summary = { societies: societies.length, markedOverdue: 0, remindersSent: 0, failed: 0 };
  for (const society of societies) {
    try {
      summary.markedOverdue += await markOverdue(society._id, now);

      summary.remindersSent += await sendReminders(society._id, now);
    } catch (err) {
      summary.failed += 1;
      logger.error(`Daily sweep failed for society ${society._id}`, err.message);
    }
  }
  return summary;
}

module.exports = { markOverdue, findReminderTargets, sendReminders, runDailySweep };
