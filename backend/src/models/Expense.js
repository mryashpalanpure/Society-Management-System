const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

const EXPENSE_CATEGORIES = [
  'SECURITY',
  'CLEANING',
  'ELECTRICITY',
  'WATER',
  'REPAIRS',
  'SALARY',
  'FESTIVAL',
  'OTHER',
];

const expenseSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    category: { type: String, enum: EXPENSE_CATEGORIES, default: 'OTHER' },
    amount: { type: Number, required: true, min: 1 },
    spentOn: { type: Date, required: true },
    notes: { type: String, trim: true, maxlength: 500 },
    billKey: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);
expenseSchema.plugin(tenantPlugin);
expenseSchema.index({ societyId: 1, spentOn: -1 });

module.exports = model('Expense', expenseSchema);
module.exports.EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;
