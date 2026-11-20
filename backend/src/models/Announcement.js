const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const announcementSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 150 },
    body: { type: String, required: true, trim: true, maxlength: 3000 },
    kind: { type: String, enum: ['NOTICE', 'EVENT'], default: 'NOTICE' },
    eventDate: Date,
    buildingIds: [{ type: Schema.Types.ObjectId, ref: 'Building' }], // empty => whole society
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
announcementSchema.plugin(tenantPlugin);
announcementSchema.index({ societyId: 1, createdAt: -1 });

module.exports = model('Announcement', announcementSchema);
