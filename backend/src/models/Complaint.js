const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const COMPLAINT_STATUSES = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];

const commentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    userName: String,
    userRole: { type: String, enum: ['SECRETARY', 'MEMBER'] },
    text: { type: String, required: true, maxlength: 1000 },
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const complaintSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building' },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    category: {
      type: String,
      enum: ['WATER', 'ELECTRICITY', 'LIFT', 'SECURITY', 'CLEANING', 'OTHER'],
      default: 'OTHER',
    },
    status: { type: String, enum: COMPLAINT_STATUSES, default: 'OPEN' },
    // Embedded: comments only exist with their complaint and stay short.
    comments: { type: [commentSchema], default: [] },
  },
  { timestamps: true },
);
complaintSchema.plugin(tenantPlugin);
complaintSchema.index({ societyId: 1, status: 1, createdAt: -1 });
complaintSchema.index({ societyId: 1, userId: 1 });

module.exports = model('Complaint', complaintSchema);
module.exports.COMPLAINT_STATUSES = COMPLAINT_STATUSES;
