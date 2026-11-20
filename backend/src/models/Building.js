const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const buildingSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 40 },
    floors: { type: Number, min: 1, max: 100 },
  },
  { timestamps: true },
);
buildingSchema.plugin(tenantPlugin);
buildingSchema.index({ societyId: 1, name: 1 }, { unique: true });

module.exports = model('Building', buildingSchema);
