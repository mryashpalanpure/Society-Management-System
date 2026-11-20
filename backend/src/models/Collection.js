const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const collectionSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    type: {
      type: String,
      enum: ['MAINTENANCE', 'FESTIVAL', 'REPAIR_FUND', 'CUSTOM'],
      required: true,
    },
    description: { type: String, trim: true, maxlength: 1000 },
    amount: { type: Number, required: true, min: 1 }, // rupees per flat
    dueDate: { type: Date, required: true },
    buildingIds: [{ type: Schema.Types.ObjectId, ref: 'Building' }], // empty => whole society
    status: { type: String, enum: ['ACTIVE', 'CLOSED'], default: 'ACTIVE' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
collectionSchema.plugin(tenantPlugin);
collectionSchema.index({ societyId: 1, dueDate: -1 });

module.exports = model('Collection', collectionSchema);
