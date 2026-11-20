const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const pollSchema = new Schema(
  {
    question: { type: String, required: true, trim: true, maxlength: 200 },
    options: {
      type: [new Schema({ text: { type: String, required: true, trim: true, maxlength: 100 } })],
      validate: (v) => v.length >= 2 && v.length <= 6,
    },
    buildingIds: [{ type: Schema.Types.ObjectId, ref: 'Building' }],
    closesAt: { type: Date, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
pollSchema.plugin(tenantPlugin);
pollSchema.index({ societyId: 1, closesAt: -1 });

module.exports = model('Poll', pollSchema);
