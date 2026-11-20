const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const auditLogSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorName: String,
    action: { type: String, required: true }, // e.g. PAYMENT_VERIFIED
    entity: { type: String, required: true },
    entityId: Schema.Types.ObjectId,
    meta: Schema.Types.Mixed,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
auditLogSchema.plugin(tenantPlugin);
auditLogSchema.index({ societyId: 1, createdAt: -1 });

module.exports = model('AuditLog', auditLogSchema);
