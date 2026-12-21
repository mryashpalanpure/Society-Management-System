const asyncHandler = require('../utils/asyncHandler');
const { ok } = require('../utils/response');
const { ctx } = require('../utils/context');
const members = require('../services/member.service');

exports.list = asyncHandler(async (req, res) => {
  const { items, meta } = await members.list(ctx(req), req.query);
  return ok(res, items, meta);
});
exports.getOne = asyncHandler(async (req, res) =>
  ok(res, await members.getById(ctx(req), req.params.id)),
);
exports.updateMe = asyncHandler(async (req, res) =>
  ok(res, await members.updateOwnProfile(ctx(req), req.body)),
);
