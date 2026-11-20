const crypto = require('crypto');
const AppError = require('../utils/AppError');
const {
  paymentRepo,
  collectionRepo,
  societyRepo,
  userRepo,
  buildingRepo,
  flatRepo,
} = require('../repositories');
const { storeUpload, getStorage } = require('../storage');
const audit = require('./audit.service');
const notifications = require('./notification.service');
const { generateReceiptPdf } = require('./receipt.service');

const SUBMITTABLE = ['PENDING', 'OVERDUE', 'REJECTED'];

/** A member may only touch payments of their own flat; anything else is a 404 (no existence leak). */
async function loadOwnPayment(ctx, id) {
  const payment = await paymentRepo.findById(ctx.societyId, id);
  if (!payment || String(payment.flatId) !== String(ctx.user.flatId))
    throw AppError.notFound('Payment not found');
  return payment;
}

async function listMine(ctx) {
  return paymentRepo.find(
    ctx.societyId,
    { flatId: ctx.user.flatId },
    { sort: { dueDate: -1 }, populate: [{ path: 'collectionId', select: 'title type dueDate' }] },
  );
}

async function submit(ctx, id, { utr, method }, file) {
  const payment = await loadOwnPayment(ctx, id);
  if (!SUBMITTABLE.includes(payment.status)) {
    throw AppError.conflict(
      `A ${payment.status.toLowerCase()} payment cannot be submitted again`,
      'INVALID_STATE',
    );
  }
  const screenshotKey = await storeUpload(file, { societyId: ctx.societyId, folder: 'payments' });
  let updated;
  try {
    updated = await paymentRepo.updateById(ctx.societyId, id, {
      $set: {
        status: 'SUBMITTED',
        utr,
        method,
        screenshotKey,
        userId: ctx.user.id,
        submittedAt: new Date(),
      },
      $unset: { rejectionReason: 1 },
    });
  } catch (err) {
    await getStorage()
      .remove(screenshotKey)
      .catch(() => undefined);
    if (err.code === 11000)
      throw AppError.conflict('This transaction id was already used', 'DUPLICATE_UTR');
    throw err;
  }

  const [collection, secretaries] = await Promise.all([
    collectionRepo.findById(ctx.societyId, payment.collectionId),
    notifications.secretariesOf(ctx.societyId),
  ]);
  await notifications.fanOut(ctx.societyId, secretaries, {
    title: 'Payment awaiting verification',
    body: `${ctx.user.name} submitted Rs. ${payment.amount} for ${collection?.title}`,
    type: 'PAYMENT',
    refId: payment._id,
  });
  return updated;
}

/** Secretary decision. Only SUBMITTED payments can be verified. */
async function verify(ctx, id, { decision, reason }) {
  const payment = await paymentRepo.findByIdOrFail(ctx.societyId, id, 'Payment');
  if (payment.status !== 'SUBMITTED') {
    throw AppError.conflict('Only submitted payments can be verified', 'INVALID_STATE');
  }
  const approved = decision === 'APPROVED';
  const base = { verifiedBy: ctx.user.id, verifiedAt: new Date() };
  const update = approved
    ? {
        $set: {
          ...base,
          status: 'PAID',
          receiptNo: `RCT-${new Date().getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
        },
        $unset: { rejectionReason: 1 },
      }
    : { $set: { ...base, status: 'REJECTED', rejectionReason: reason } };
  const updated = await paymentRepo.updateById(ctx.societyId, id, update);

  await audit.record(
    ctx,
    approved ? 'PAYMENT_APPROVED' : 'PAYMENT_REJECTED',
    'Payment',
    payment._id,
    { reason, amount: payment.amount },
  );
  const payer =
    payment.userId &&
    (await userRepo.findById(ctx.societyId, payment.userId, { select: 'name email' }));
  if (payer) {
    await notifications.fanOut(ctx.societyId, [payer], {
      title: approved ? 'Payment approved' : 'Payment rejected',
      body: approved ? `Receipt ${updated.receiptNo} is ready.` : `Reason: ${reason}`,
      type: 'PAYMENT',
      refId: payment._id,
    });
  }
  return updated;
}

async function receipt(ctx, id) {
  const payment = await paymentRepo.findByIdOrFail(ctx.societyId, id, 'Payment');
  if (ctx.user.role === 'MEMBER' && String(payment.flatId) !== String(ctx.user.flatId)) {
    throw AppError.notFound('Payment not found');
  }
  if (payment.status !== 'PAID')
    throw AppError.conflict('Receipt is available only for paid payments', 'INVALID_STATE');

  const [collection, society, building, flat, resident] = await Promise.all([
    collectionRepo.findById(ctx.societyId, payment.collectionId),
    societyRepo.findById(ctx.societyId),
    buildingRepo.findById(ctx.societyId, payment.buildingId),
    flatRepo.findById(ctx.societyId, payment.flatId),
    payment.userId ? userRepo.findById(ctx.societyId, payment.userId, { select: 'name' }) : null,
  ]);
  const buffer = await generateReceiptPdf({
    payment,
    collection,
    society,
    building,
    flat,
    resident,
  });
  return { buffer, filename: `${payment.receiptNo}.pdf` };
}

module.exports = { listMine, submit, verify, receipt };
