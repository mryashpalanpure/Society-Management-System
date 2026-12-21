const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/response');
const auth = require('../services/auth.service');

exports.registerSociety = asyncHandler(async (req, res) =>
  created(res, await auth.registerSociety(req.body)),
);
exports.registerResident = asyncHandler(async (req, res) =>
  created(res, await auth.registerResident(req.body)),
);
exports.login = asyncHandler(async (req, res) => ok(res, await auth.login(req.body)));
exports.refresh = asyncHandler(async (req, res) =>
  ok(res, await auth.refresh(req.body.refreshToken)),
);
exports.logout = asyncHandler(async (req, res) =>
  ok(res, await auth.logout(req.body.refreshToken)),
);
exports.me = asyncHandler(async (req, res) => ok(res, await auth.me(req.user.id)));
