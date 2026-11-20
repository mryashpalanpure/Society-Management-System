const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

/** Emergency directory entry (security, ambulance, plumber...). buildingId empty => whole society. */
const emergencyServiceSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 80 },
    category: {
      type: String,
      enum: ['SECURITY', 'MEDICAL', 'FIRE', 'POLICE', 'PLUMBER', 'ELECTRICIAN', 'LIFT', 'OTHER'],
      default: 'OTHER',
    },
    phone: { type: String, required: true, match: /^(?:[6-9]\d{9}|\d{3,5})$/ },
    buildingId: { type: Schema.Types.ObjectId, ref: 'Building' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
emergencyServiceSchema.plugin(tenantPlugin);
emergencyServiceSchema.index({ societyId: 1, buildingId: 1 });

module.exports = model('EmergencyService', emergencyServiceSchema);
