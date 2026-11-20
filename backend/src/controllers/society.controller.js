const asyncHandler = require('../utils/asyncHandler');
const { ok, created } = require('../utils/response');
const { ctx } = require('../utils/context');
const society = require('../services/society.service');
const buildings = require('../services/building.service');
const emergency = require('../services/emergency.service');

exports.publicSocieties = asyncHandler(async (_req, res) => ok(res, await society.listPublic()));
exports.publicBuildings = asyncHandler(async (req, res) =>
  ok(res, await buildings.publicBuildings(req.params.societyId)),
);
exports.publicFlats = asyncHandler(async (req, res) =>
  ok(res, await buildings.publicFlats(req.params.societyId, req.params.buildingId)),
);

exports.adminList = asyncHandler(async (req, res) =>
  ok(res, await society.listForAdmin(req.query)),
);
exports.adminSetStatus = asyncHandler(async (req, res) =>
  ok(res, await society.setStatus(req.params.id, req.body, req.user)),
);

exports.getMine = asyncHandler(async (req, res) =>
  ok(res, await society.getMine(req.user.societyId)),
);
exports.updateBankDetails = asyncHandler(async (req, res) =>
  ok(res, await society.updateBankDetails(ctx(req), req.body, req.file)),
);

exports.listBuildings = asyncHandler(async (req, res) => ok(res, await buildings.list(ctx(req))));
exports.createBuilding = asyncHandler(async (req, res) =>
  created(res, await buildings.create(ctx(req), req.body)),
);
exports.addFlats = asyncHandler(async (req, res) =>
  created(res, await buildings.addFlats(ctx(req), req.params.id, req.body)),
);
exports.listFlats = asyncHandler(async (req, res) =>
  ok(res, await buildings.listFlats(ctx(req), req.params.id)),
);

exports.listEmergency = asyncHandler(async (req, res) =>
  ok(res, await emergency.list(ctx(req), req.query)),
);
exports.createEmergency = asyncHandler(async (req, res) =>
  created(res, await emergency.create(ctx(req), req.body)),
);
exports.removeEmergency = asyncHandler(async (req, res) =>
  ok(res, await emergency.remove(ctx(req), req.params.id)),
);
