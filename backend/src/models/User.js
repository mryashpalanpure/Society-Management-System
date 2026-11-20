const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const memberSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    age: { type: Number, required: true, min: 0, max: 120 },
    relation: { type: String, required: true, trim: true, maxlength: 40 },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    role: { type: String, enum: ['PLATFORM_ADMIN', 'SECRETARY', 'MEMBER'], required: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    username: { type: String, lowercase: true, trim: true, unique: true, sparse: true },
    passwordHash: { type: String, required: true, select: false },
    mobile: { type: String, match: /^[6-9]\d{9}$/ },
    mobileVerified: { type: Boolean, default: false },
    status: {
      type: String,
      enum: ['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED'],
      default: 'PENDING',
    },
    rejectionReason: String,
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building' },
    flatId: { type: Schema.Types.ObjectId, ref: 'Flat' },
    // Embedded: a family is always loaded with its head and is small (bounded by validator).
    family: {
      headName: { type: String, trim: true, maxlength: 80 },
      members: { type: [memberSchema], default: [] },
    },
    emergencyContact: {
      name: { type: String, trim: true, maxlength: 80 },
      relation: { type: String, trim: true, maxlength: 40 },
      mobile: { type: String, match: /^[6-9]\d{9}$/ },
    },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    approvedAt: Date,
  },
  { timestamps: true },
);
// PLATFORM_ADMIN has no society, so societyId is optional here; the guard still applies to queries.
userSchema.plugin(tenantPlugin, { required: false });

userSchema.index({ societyId: 1, role: 1, status: 1 });
userSchema.index({ societyId: 1, buildingId: 1, status: 1 });
// One live (pending/active) resident account per flat. Needs MongoDB >= 6.0 for $in in partial indexes.
userSchema.index(
  { flatId: 1 },
  {
    unique: true,
    partialFilterExpression: { role: 'MEMBER', status: { $in: ['PENDING', 'ACTIVE'] } },
  },
);

userSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    delete ret.__v;
    return ret;
  },
});

module.exports = model('User', userSchema);
