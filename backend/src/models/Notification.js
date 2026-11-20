const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: ['ANNOUNCEMENT', 'COLLECTION', 'PAYMENT', 'MEMBER', 'COMPLAINT', 'POLL', 'REMINDER'],
      required: true,
    },
    title: { type: String, required: true, maxlength: 150 },
    body: { type: String, maxlength: 500 },
    refId: Schema.Types.ObjectId,
    readAt: Date,
  },
  { timestamps: true },
);
notificationSchema.plugin(tenantPlugin);
notificationSchema.index({ societyId: 1, userId: 1, createdAt: -1 });

module.exports = model('Notification', notificationSchema);
