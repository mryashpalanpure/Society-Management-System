const { z, objectId, month, pagination, buildingIds } = require('./common');
const { EXPENSE_CATEGORIES } = require('../models/Expense');

const collection = z.object({
  title: z.string().trim().min(3).max(120),
  type: z.enum(['MAINTENANCE', 'FESTIVAL', 'REPAIR_FUND', 'CUSTOM']),
  description: z.string().trim().max(1000).optional(),
  amount: z.coerce.number().positive().max(10000000),
  dueDate: z.coerce.date(),
  buildingIds,
});

const paymentSubmit = z.object({
  utr: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{8,30}$/, 'Transaction / UTR id must be 8-30 letters or digits'),
  method: z.enum(['UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE', 'OTHER']).default('UPI'),
});

const paymentVerify = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    reason: z.string().trim().min(3).max(300).optional(),
  })
  .refine((v) => v.decision !== 'REJECTED' || v.reason, {
    path: ['reason'],
    message: 'Reason is required to reject',
  });

const paymentListQuery = z.object({
  status: z.enum(['PENDING', 'SUBMITTED', 'PAID', 'REJECTED', 'OVERDUE']).optional(),
});

const expense = z.object({
  title: z.string().trim().min(3).max(120),
  category: z.enum(EXPENSE_CATEGORIES).default('OTHER'),
  amount: z.coerce.number().positive().max(10000000),
  spentOn: z.coerce.date(),
  notes: z.string().trim().max(500).optional(),
});

const expenseQuery = z.object({ month: month.optional(), ...pagination });
const reportQuery = z.object({ month });
const collectionIdParam = z.object({ id: objectId });

module.exports = {
  collection,
  paymentSubmit,
  paymentVerify,
  paymentListQuery,
  expense,
  expenseQuery,
  reportQuery,
  collectionIdParam,
};
