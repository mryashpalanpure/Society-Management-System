const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

/** Referenced (not embedded in Building): a building can have hundreds of flats and flats are queried alone. */
const flatSchema = new Schema(
  {
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building', required: true },
    number: { type: String, required: true, trim: true, maxlength: 10 },
    floor: { type: Number, min: 0 },
  },
  { timestamps: true },
);
flatSchema.plugin(tenantPlugin);
flatSchema.index({ societyId: 1, buildingId: 1, number: 1 }, { unique: true });

module.exports = model('Flat', flatSchema);
