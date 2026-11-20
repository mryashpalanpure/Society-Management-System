const AppError = require('../utils/AppError');
const { expenseRepo } = require('../repositories');
const { storeUpload, getStorage } = require('../storage');
const { monthRange } = require('../utils/dates');
const { parsePagination, pageMeta } = require('../utils/pagination');
const audit = require('./audit.service');

async function create(ctx, body, billFile) {
  const billKey = billFile
    ? await storeUpload(billFile, { societyId: ctx.societyId, folder: 'bills' })
    : undefined;
  const expense = await expenseRepo.create(ctx.societyId, {
    ...body,
    billKey,
    createdBy: ctx.user.id,
  });
  await audit.record(ctx, 'EXPENSE_RECORDED', 'Expense', expense._id, {
    title: expense.title,
    amount: expense.amount,
  });
  return expense;
}

async function list(ctx, { month, ...query }) {
  const { page, limit, skip } = parsePagination(query);
  const filter = {};
  const range = month && monthRange(month);
  if (range) filter.spentOn = { $gte: range.start, $lt: range.end };
  const [items, total] = await Promise.all([
    expenseRepo.find(ctx.societyId, filter, { sort: { spentOn: -1 }, skip, limit }),
    expenseRepo.count(ctx.societyId, filter),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

async function remove(ctx, id) {
  const removed = await expenseRepo.deleteById(ctx.societyId, id);
  if (!removed) throw AppError.notFound('Expense not found');
  if (removed.billKey)
    await getStorage()
      .remove(removed.billKey)
      .catch(() => undefined);
  await audit.record(ctx, 'EXPENSE_DELETED', 'Expense', removed._id, {
    title: removed.title,
    amount: removed.amount,
  });
  return { deleted: true };
}

module.exports = { create, list, remove };
