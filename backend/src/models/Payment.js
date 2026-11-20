const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const PAYMENT_STATUSES = ['PENDING', 'SUBMITTED', 'PAID', 'REJECTED', 'OVERDUE'];

/** One row per (collection, flat): the per-flat "due" that moves through the verification flow. */
const paymentSchema = new Schema(
  {
    collectionId: { type: Schema.Types.ObjectId, ref: 'Collection', required: true },
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building', required: true },
    flatId: { type: Schema.Types.ObjectId, ref: 'Flat', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User' }, // resident who submitted
    amount: { type: Number, required: true, min: 1 },
    dueDate: { type: Date, required: true }, // denormalised for the overdue sweep
    status: { type: String, enum: PAYMENT_STATUSES, default: 'PENDING' },
    method: { type: String, enum: ['UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE', 'OTHER'] },
    utr: { type: String, trim: true, uppercase: true },
    screenshotKey: String,
    submittedAt: Date,
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    verifiedAt: Date,
    rejectionReason: { type: String, maxlength: 300 },
    receiptNo: String,
    lastRemindedAt: Date,
  },
  { timestamps: true },
);
paymentSchema.plugin(tenantPlugin);
paymentSchema.index({ societyId: 1, collectionId: 1, flatId: 1 }, { unique: true });
paymentSchema.index({ societyId: 1, status: 1, dueDate: 1 });
paymentSchema.index({ societyId: 1, flatId: 1 });
// A transaction id can be used only once per society (fraud / double-submit guard).
paymentSchema.index(
  { societyId: 1, utr: 1 },
  { unique: true, partialFilterExpression: { utr: { $type: 'string' } } },
);

module.exports = model('Payment', paymentSchema);
module.exports.PAYMENT_STATUSES = PAYMENT_STATUSES;
