const AppError = require('../utils/AppError');
const { paymentRepo, expenseRepo, collectionRepo } = require('../repositories');
const { monthRange } = require('../utils/dates');

const total = (rows) => (rows[0] ? rows[0].total : 0);

/** Monthly transparency report: income (verified payments) vs expenses, with running balance. */
async function monthly(ctx, month) {
  const range = monthRange(month);
  if (!range) throw AppError.badRequest('Month must be YYYY-MM');
  const { start, end } = range;
  const paidInMonth = { status: 'PAID', verifiedAt: { $gte: start, $lt: end } };
  const sum = [{ $group: { _id: null, total: { $sum: '$amount' } } }];

  const [byCollection, byCategory, priorIncome, priorExpense, incomeCount] = await Promise.all([
    paymentRepo.aggregate(ctx.societyId, [
      { $match: paidInMonth },
      { $group: { _id: '$collectionId', total: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]),
    expenseRepo.aggregate(ctx.societyId, [
      { $match: { spentOn: { $gte: start, $lt: end } } },
      { $group: { _id: '$category', total: { $sum: '$amount' }, count: { $sum: 1 } } },
      { $sort: { total: -1 } },
    ]),
    paymentRepo.aggregate(ctx.societyId, [
      { $match: { status: 'PAID', verifiedAt: { $lt: start } } },
      ...sum,
    ]),
    expenseRepo.aggregate(ctx.societyId, [{ $match: { spentOn: { $lt: start } } }, ...sum]),
    paymentRepo.count(ctx.societyId, paidInMonth),
  ]);

  const collections = await collectionRepo.find(
    ctx.societyId,
    { _id: { $in: byCollection.map((c) => c._id) } },
    { select: 'title' },
  );
  const titles = new Map(collections.map((c) => [String(c._id), c.title]));

  const incomeTotal = byCollection.reduce((s, c) => s + c.total, 0);
  const expenseTotal = byCategory.reduce((s, c) => s + c.total, 0);
  const openingBalance = total(priorIncome) - total(priorExpense);

  return {
    month,
    openingBalance,
    income: {
      total: incomeTotal,
      payments: incomeCount,
      byCollection: byCollection.map((c) => ({
        collectionId: c._id,
        title: titles.get(String(c._id)) || 'Collection',
        total: c.total,
        count: c.count,
      })),
    },
    expenses: {
      total: expenseTotal,
      byCategory: byCategory.map((c) => ({ category: c._id, total: c.total, count: c.count })),
    },
    net: incomeTotal - expenseTotal,
    closingBalance: openingBalance + incomeTotal - expenseTotal,
  };
}

module.exports = { monthly };
