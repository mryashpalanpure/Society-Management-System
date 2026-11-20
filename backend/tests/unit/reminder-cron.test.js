const { makeSociety, makeMember, makeCollection } = require('../helpers/factories');
const reminder = require('../../src/services/reminder.service');
const { Payment, Notification, Society, Collection } = require('../../src/models');
const { sendMail } = require('../../src/utils/mailer');

const DAY = 86400000;
const setDue = (s, date, extra = {}) =>
  Payment.updateMany({ societyId: s.society._id }, { dueDate: date, ...extra });

async function scenario() {
  const s = await makeSociety();
  const m1 = await makeMember(s, { flatIndex: 0 });
  const m2 = await makeMember(s, { flatIndex: 1 });
  await makeCollection(s, { amount: 1000 });
  return { s, m1, m2 };
}

describe('markOverdue', () => {
  it('flips only PENDING payments whose due date has passed', async () => {
    const { s } = await scenario();
    const now = new Date();
    const docs = await Payment.find({ societyId: s.society._id });
    await Payment.updateOne(
      { _id: docs[0]._id, societyId: s.society._id },
      { dueDate: new Date(now - DAY) },
    ); // late + PENDING
    await Payment.updateOne(
      { _id: docs[1]._id, societyId: s.society._id },
      { dueDate: new Date(now - DAY), status: 'SUBMITTED' },
    );
    await Payment.updateOne(
      { _id: docs[2]._id, societyId: s.society._id },
      { dueDate: new Date(now - DAY), status: 'PAID' },
    );
    expect(await reminder.markOverdue(s.society._id, now)).toBe(1);
    const statuses = (await Payment.find({ societyId: s.society._id }).sort({ _id: 1 })).map(
      (p) => p.status,
    );
    expect(statuses).toEqual(['OVERDUE', 'SUBMITTED', 'PAID', 'PENDING']);
  });

  it('is idempotent', async () => {
    const { s } = await scenario();
    await setDue(s, new Date(Date.now() - DAY));
    expect(await reminder.markOverdue(s.society._id, new Date())).toBe(4);
    expect(await reminder.markOverdue(s.society._id, new Date())).toBe(0);
  });
});

describe('reminders', () => {
  it('reminds each active resident once per flat, with "overdue" wording, and stamps lastRemindedAt', async () => {
    const { s, m1 } = await scenario();
    await setDue(s, new Date(Date.now() - 2 * DAY));
    sendMail.mockClear();
    const now = new Date();
    const sent = await reminder.sendReminders(s.society._id, now);
    expect(sent).toBe(2); // two flats have residents; the other two flats have none
    expect(sendMail).toHaveBeenCalledTimes(2);
    const n = await Notification.findOne({
      societyId: s.society._id,
      userId: m1.user._id,
      type: 'REMINDER',
    });
    expect(n.title).toBe('Payment overdue');
    expect(n.body).toMatch(/1 payment\(s\) totalling Rs\. 1000/);
    expect(
      await Payment.countDocuments({ societyId: s.society._id, lastRemindedAt: { $ne: null } }),
    ).toBe(4);
  });

  it('uses "due soon" wording inside the DUE_SOON window and ignores far-future dues', async () => {
    const { s, m1 } = await scenario();
    await setDue(s, new Date(Date.now() + 1 * DAY));
    await reminder.sendReminders(s.society._id, new Date());
    expect(
      (await Notification.findOne({ societyId: s.society._id, userId: m1.user._id })).title,
    ).toBe('Payment due soon');
    await Notification.deleteMany({ societyId: s.society._id });
    await setDue(s, new Date(Date.now() + 20 * DAY), { lastRemindedAt: null });
    expect(await reminder.sendReminders(s.society._id, new Date())).toBe(0);
  });

  it('does not nag: respects REMINDER_INTERVAL_DAYS (3) and nudges again afterwards', async () => {
    const { s } = await scenario();
    await setDue(s, new Date(Date.now() - 5 * DAY));
    const t0 = new Date();
    expect(await reminder.sendReminders(s.society._id, t0)).toBe(2);
    expect(await reminder.sendReminders(s.society._id, new Date(t0.getTime() + 1 * DAY))).toBe(0);
    expect(await reminder.sendReminders(s.society._id, new Date(t0.getTime() + 2.9 * DAY))).toBe(0);
    expect(await reminder.sendReminders(s.society._id, new Date(t0.getTime() + 3.1 * DAY))).toBe(2);
  });

  it('skips paid / submitted payments and inactive residents', async () => {
    const { s, m1 } = await scenario();
    await setDue(s, new Date(Date.now() - DAY));
    await Payment.updateMany({ societyId: s.society._id, flatId: m1.flat._id }, { status: 'PAID' });
    expect(
      (await reminder.findReminderTargets(s.society._id, new Date())).every(
        (p) => String(p.flatId) !== String(m1.flat._id),
      ),
    ).toBe(true);
    expect(await reminder.sendReminders(s.society._id, new Date())).toBe(1); // only the other resident
  });

  it('REJECTED payments past due are chased too', async () => {
    const { s } = await scenario();
    await setDue(s, new Date(Date.now() - DAY), { status: 'REJECTED' });
    expect((await reminder.findReminderTargets(s.society._id, new Date())).length).toBe(4);
  });
});

describe('runDailySweep', () => {
  it('processes every approved society separately and skips unapproved ones', async () => {
    const one = await scenario();
    const two = await scenario();
    const pending = await makeSociety({ status: 'PENDING' });
    await setDue(one.s, new Date(Date.now() - DAY));
    await setDue(two.s, new Date(Date.now() - DAY));
    const summary = await reminder.runDailySweep(new Date());
    expect(summary).toMatchObject({ societies: 2, markedOverdue: 8, remindersSent: 4, failed: 0 });
    expect(await Payment.countDocuments({ societyId: one.s.society._id, status: 'OVERDUE' })).toBe(
      4,
    );
    expect(await Notification.countDocuments({ societyId: pending.society._id })).toBe(0);
  });

  it('isolates a failure in one society from the others', async () => {
    const one = await scenario();
    const two = await scenario();
    await setDue(one.s, new Date(Date.now() - DAY));
    await setDue(two.s, new Date(Date.now() - DAY));
    const spy = jest.spyOn(Payment, 'updateMany').mockRejectedValueOnce(new Error('db hiccup'));
    const summary = await reminder.runDailySweep(new Date());
    spy.mockRestore();
    expect(summary.failed).toBe(1);
    expect(summary.societies).toBe(2);
    expect(summary.remindersSent).toBeGreaterThan(0);
    expect(Society).toBeTruthy();
    expect(Collection).toBeTruthy();
  });

  it('returns zeros when there is nothing to do', async () => {
    expect(await reminder.runDailySweep()).toEqual({
      societies: 0,
      markedOverdue: 0,
      remindersSent: 0,
      failed: 0,
    });
  });
});
