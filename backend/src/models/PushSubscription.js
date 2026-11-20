const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const pushSubscriptionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    endpoint: { type: String, required: true },
    keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
  },
  { timestamps: true },
);
pushSubscriptionSchema.plugin(tenantPlugin);
pushSubscriptionSchema.index({ endpoint: 1 }, { unique: true });
pushSubscriptionSchema.index({ societyId: 1, userId: 1 });

module.exports = model('PushSubscription', pushSubscriptionSchema);
