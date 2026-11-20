const { Schema, model } = require('mongoose');

/** Tenant root. Not tenant-scoped itself (it IS the tenant). */
const societySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    state: { type: String, trim: true, maxlength: 80 },
    pincode: { type: String, match: /^\d{6}$/ },
    // Embedded snapshot: always read together with the society, tiny and bounded.
    secretary: {
      name: { type: String, required: true, trim: true },
      email: { type: String, required: true, lowercase: true, trim: true },
      mobile: { type: String, required: true },
    },
    status: {
      type: String,
      enum: ['PENDING', 'APPROVED', 'REJECTED'],
      default: 'PENDING',
      index: true,
    },
    rejectionReason: String,
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
    bankDetails: {
      accountName: String,
      accountNumber: String,
      ifsc: String,
      bankName: String,
      upiId: String,
    },
    upiQrKey: String,
  },
  { timestamps: true },
);

societySchema.index(
  { name: 1, city: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);

module.exports = model('Society', societySchema);
