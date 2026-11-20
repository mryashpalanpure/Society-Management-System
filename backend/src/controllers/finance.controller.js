const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/response');
const { ctx } = require('../utils/context');
const collections = require('../services/collection.service');
const payments = require('../services/payment.service');
const expenses = require('../services/expense.service');
const reports = require('../services/report.service');

exports.createCollection = asyncHandler(async (req, res) =>
  created(res, await collections.create(ctx(req), req.body)),
);
exports.listCollections = asyncHandler(async (req, res) =>
  ok(res, await collections.list(ctx(req))),
);
exports.getCollection = asyncHandler(async (req, res) =>
  ok(res, await collections.get(ctx(req), req.params.id)),
);
exports.collectionPayments = asyncHandler(async (req, res) =>
  ok(res, await collections.listPayments(ctx(req), req.params.id, req.query)),
);
exports.defaulters = asyncHandler(async (req, res) =>
  ok(res, await collections.defaulters(ctx(req))),
);
exports.exportCollection = asyncHandler(async (req, res) => {
  const { csv, filename } = await collections.exportCsv(ctx(req), req.params.id);
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(csv);
});

exports.myPayments = asyncHandler(async (req, res) => ok(res, await payments.listMine(ctx(req))));
exports.submitPayment = asyncHandler(async (req, res) =>
  ok(res, await payments.submit(ctx(req), req.params.id, req.body, req.file)),
);
exports.verifyPayment = asyncHandler(async (req, res) =>
  ok(res, await payments.verify(ctx(req), req.params.id, req.body)),
);
exports.receipt = asyncHandler(async (req, res) => {
  const { buffer, filename } = await payments.receipt(ctx(req), req.params.id);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  return res.send(buffer);
});

exports.createExpense = asyncHandler(async (req, res) =>
  created(res, await expenses.create(ctx(req), req.body, req.file)),
);
exports.listExpenses = asyncHandler(async (req, res) => {
  const { items, meta } = await expenses.list(ctx(req), req.query);
  return ok(res, items, meta);
});
exports.removeExpense = asyncHandler(async (req, res) =>
  ok(res, await expenses.remove(ctx(req), req.params.id)),
);
exports.monthlyReport = asyncHandler(async (req, res) =>
  ok(res, await reports.monthly(ctx(req), req.query.month)),
);
