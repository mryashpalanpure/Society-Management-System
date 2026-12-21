const AppError = require('../utils/AppError');
const { buildingRepo, flatRepo } = require('../repositories');

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Throws unless every id is a building of this society (stops cross-tenant id injection). */
async function assertBuildings(societyId, buildingIds = []) {
  const unique = [...new Set(buildingIds.map(String))];
  if (!unique.length) return unique;
  const count = await buildingRepo.count(societyId, { _id: { $in: unique } });
  if (count !== unique.length) throw AppError.badRequest('One or more buildings are invalid');
  return unique;
}

/**
 * Validates buildingIds and normalizes "all currently existing buildings selected" to `[]`
 * (whole society), so future buildings added during resident registration are included automatically.
 */
async function normalizeWholeSocietyBuildingIds(societyId, buildingIds = []) {
  const unique = await assertBuildings(societyId, buildingIds);
  if (!unique.length) return unique;
  const totalBuildings = await buildingRepo.count(societyId, {});
  return unique.length === totalBuildings ? [] : unique;
}

/**
 * Returns true when a doc with `buildingIds` applies to `targetBuilding`.
 * Handles both explicit whole-society docs (`[]`/missing/null) and legacy docs created when
 * the secretary checked every building that existed before `targetBuilding` was created.
 */
function appliesToBuilding(doc, buildings, targetBuilding) {
  const ids = Array.isArray(doc.buildingIds) ? doc.buildingIds.map(String) : [];
  if (!ids.length) return true;
  if (!targetBuilding) return false;
  if (ids.includes(String(targetBuilding._id))) return true;

  const docCreatedAt = doc.createdAt ? new Date(doc.createdAt).getTime() : null;
  const targetCreatedAt = targetBuilding.createdAt
    ? new Date(targetBuilding.createdAt).getTime()
    : null;
  if (docCreatedAt === null || targetCreatedAt === null || targetCreatedAt <= docCreatedAt) {
    return false;
  }

  const existedAtDocCreation = buildings.filter(
    (b) => b.createdAt && new Date(b.createdAt).getTime() <= docCreatedAt,
  );
  if (!existedAtDocCreation.length) return false;
  const idSet = new Set(ids);
  return existedAtDocCreation.every((b) => idSet.has(String(b._id)));
}

async function list(ctx) {
  const [buildings, counts] = await Promise.all([
    buildingRepo.find(ctx.societyId, {}, { sort: { name: 1 } }),
    flatRepo.aggregate(ctx.societyId, [{ $group: { _id: '$buildingId', flats: { $sum: 1 } } }]),
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.flats]));
  return buildings.map((b) => ({ ...b, flatCount: byId.get(String(b._id)) || 0 }));
}

async function findOrCreateBuilding(societyId, rawName) {
  const name = rawName.trim();
  const filter = { name: { $regex: `^${escapeRegex(name)}$`, $options: 'i' } };
  let building = await buildingRepo.findOne(societyId, filter);
  if (!building) {
    try {
      building = await buildingRepo.create(societyId, { name });
    } catch (err) {
      if (err.code !== 11000) throw err;
      building = await buildingRepo.findOne(societyId, filter);
    }
  }
  return building;
}

async function findOrCreateFlat(societyId, buildingId, rawNumber) {
  const number = rawNumber.trim();
  const filter = { buildingId, number: { $regex: `^${escapeRegex(number)}$`, $options: 'i' } };
  let flat = await flatRepo.findOne(societyId, filter);
  if (!flat) {
    const floor = /^\d{3,}$/.test(number) ? Number.parseInt(number.slice(0, -2), 10) : 0;
    try {
      flat = await flatRepo.create(societyId, { buildingId, number, floor });
    } catch (err) {
      if (err.code !== 11000) throw err;
      flat = await flatRepo.findOne(societyId, filter);
    }
  }
  return flat;
}

module.exports = {
  assertBuildings,
  normalizeWholeSocietyBuildingIds,
  appliesToBuilding,
  list,
  findOrCreateBuilding,
  findOrCreateFlat,
};
