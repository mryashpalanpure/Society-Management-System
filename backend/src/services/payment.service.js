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
const { toId } = require('../repositories/tenant.repository');
const { storeUpload, getStorage } = require('../storage');
const audit = require('./audit.service');
const notifications = require('./notification.service');
const { ensureFlatPayments } = require('./collection.service');
const { generateReceiptPdf } = require('./receipt.service');

const SUBMITTABLE = ['PENDING', 'OVERDUE'];

/** A member may only touch payments of their own flat; anything else is a 404 (no existence leak). */
async function loadOwnPayment(ctx, id) {
  const payment = await paymentRepo.findById(ctx.societyId, id);
  if (!payment || String(payment.flatId) !== String(ctx.user.flatId))
    throw AppError.notFound('Payment not found');
  return payment;
}

async function listMine(ctx) {
  await ensureFlatPayments(ctx.societyId, ctx.user.buildingId, ctx.user.flatId);
  return paymentRepo.find(
    ctx.societyId,
    { flatId: toId(ctx.user.flatId) },
    { sort: { dueDate: -1 }, populate: [{ path: 'collectionId', select: 'title type dueDate' }] },
  );
}

async function buildAndSaveReceipt(societyId, payment) {
  const [collection, society, building, flat, resident] = await Promise.all([
    collectionRepo.findById(societyId, payment.collectionId),
    societyRepo.findById(societyId),
    buildingRepo.findById(societyId, payment.buildingId),
    flatRepo.findById(societyId, payment.flatId),
    payment.userId
      ? userRepo.findById(societyId, payment.userId, { select: 'name email mobile' })
      : null,
  ]);
  const buffer = await generateReceiptPdf({
    payment,
    collection,
    society,
    building,
    flat,
    resident,
  });
  const receiptKey = await storeUpload(
    { buffer, mimetype: 'application/pdf' },
    { societyId, folder: 'receipts' },
  );
  return { buffer, receiptKey, collection };
}

/** Submits payment proof and immediately marks the payment PAID with a saved PDF receipt. */
async function submit(ctx, id, { utr, method }, file) {
  const payment = await loadOwnPayment(ctx, id);
  if (!SUBMITTABLE.includes(payment.status)) {
    throw AppError.conflict(
      `A ${payment.status.toLowerCase()} payment cannot be submitted again`,
      'INVALID_STATE',
    );
  }
  const screenshotKey = await storeUpload(file, { societyId: ctx.societyId, folder: 'payments' });
  const now = new Date();
  const receiptNo = `RCT-${now.getUTCFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  let updated;
  try {
    updated = await paymentRepo.updateById(ctx.societyId, id, {
      $set: {
        status: 'PAID',
        utr,
        method,
        screenshotKey,
        userId: ctx.user.id,
        submittedAt: now,
        verifiedAt: now,
        receiptNo,
      },
    });
  } catch (err) {
    await getStorage()
      .remove(screenshotKey)
      .catch(() => undefined);
    if (err.code === 11000)
      throw AppError.conflict('This transaction id was already used', 'DUPLICATE_UTR');
    throw err;
  }

  let collection;
  try {
    const saved = await buildAndSaveReceipt(ctx.societyId, updated);
    collection = saved.collection;
    updated =
      (await paymentRepo.updateById(ctx.societyId, id, {
        $set: { receiptKey: saved.receiptKey },
      })) || updated;
  } catch {
    collection = await collectionRepo.findById(ctx.societyId, payment.collectionId);
  }

  await audit.record(ctx, 'PAYMENT_PAID', 'Payment', payment._id, {
    amount: payment.amount,
    receiptNo,
  });

  const [secretaries, payer] = await Promise.all([
    notifications.secretariesOf(ctx.societyId),
    userRepo.findById(ctx.societyId, ctx.user.id, { select: 'name email' }),
  ]);
  await notifications.fanOut(ctx.societyId, secretaries, {
    title: 'Payment received',
    body: `${ctx.user.name} paid Rs. ${payment.amount} for ${collection?.title} (${receiptNo}).`,
    type: 'PAYMENT',
    refId: payment._id,
  });
  if (payer) {
    await notifications.fanOut(ctx.societyId, [payer], {
      title: 'Payment successful',
      body: `Receipt ${receiptNo} for ${collection?.title} is ready to download.`,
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

  const filename = `${payment.receiptNo || 'receipt'}.pdf`;
  if (payment.receiptKey) {
    try {
      const download = await getStorage().getDownload(payment.receiptKey);
      return { ...download, filename };
    } catch {
      /* regenerate if the stored file is missing */
    }
  }
  const { buffer, receiptKey } = await buildAndSaveReceipt(ctx.societyId, payment);
  await paymentRepo.updateById(ctx.societyId, id, { $set: { receiptKey } });
  return { buffer, filename };
}

module.exports = { listMine, submit, receipt };
