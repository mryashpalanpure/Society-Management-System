const AppError = require('../utils/AppError');
const { buildingRepo, flatRepo, userRepo, societyRepo } = require('../repositories');
const audit = require('./audit.service');

/** Flat numbers like 101,102,... 201,202 (floor * 100 + index). */
function generateFlatNumbers(floors, flatsPerFloor) {
  const numbers = [];
  for (let floor = 1; floor <= floors; floor += 1) {
    for (let i = 1; i <= flatsPerFloor; i += 1)
      numbers.push(`${floor}${String(i).padStart(2, '0')}`);
  }
  return numbers;
}

/** Throws unless every id is a building of this society (stops cross-tenant id injection). */
async function assertBuildings(societyId, buildingIds = []) {
  const unique = [...new Set(buildingIds.map(String))];
  if (!unique.length) return unique;
  const count = await buildingRepo.count(societyId, { _id: { $in: unique } });
  if (count !== unique.length) throw AppError.badRequest('One or more buildings are invalid');
  return unique;
}

async function list(ctx) {
  const [buildings, counts] = await Promise.all([
    buildingRepo.find(ctx.societyId, {}, { sort: { name: 1 } }),
    flatRepo.aggregate(ctx.societyId, [{ $group: { _id: '$buildingId', flats: { $sum: 1 } } }]),
  ]);
  const byId = new Map(counts.map((c) => [String(c._id), c.flats]));
  return buildings.map((b) => ({ ...b, flatCount: byId.get(String(b._id)) || 0 }));
}

async function create(ctx, body) {
  const building = await buildingRepo.create(ctx.societyId, body);
  await audit.record(ctx, 'BUILDING_CREATED', 'Building', building._id, { name: building.name });
  return building;
}

async function addFlats(ctx, buildingId, body) {
  const building = await buildingRepo.findByIdOrFail(ctx.societyId, buildingId, 'Building');
  const wanted = [...new Set(body.numbers || generateFlatNumbers(body.floors, body.flatsPerFloor))];
  const existing = await flatRepo.find(ctx.societyId, { buildingId }, { select: 'number' });
  const taken = new Set(existing.map((f) => f.number));
  const fresh = wanted.filter((n) => !taken.has(n));
  if (fresh.length) {
    await flatRepo.createMany(
      ctx.societyId,
      fresh.map((number) => ({
        buildingId,
        number,
        floor: Number.parseInt(number.slice(0, -2), 10) || 0,
      })),
    );
  }
  await audit.record(ctx, 'FLATS_ADDED', 'Building', building._id, { added: fresh.length });
  return { added: fresh.length, skipped: wanted.length - fresh.length };
}

async function flatsWithOccupancy(societyId, buildingId) {
  const [flats, residents] = await Promise.all([
    flatRepo.find(societyId, { buildingId }, { sort: { number: 1 } }),
    userRepo.find(
      societyId,
      { buildingId, role: 'MEMBER', status: { $in: ['PENDING', 'ACTIVE'] } },
      { select: 'flatId' },
    ),
  ]);
  const occupied = new Set(residents.map((r) => String(r.flatId)));
  return flats.map((f) => ({
    _id: f._id,
    number: f.number,
    floor: f.floor,
    occupied: occupied.has(String(f._id)),
  }));
}

async function listFlats(ctx, buildingId) {
  await buildingRepo.findByIdOrFail(ctx.societyId, buildingId, 'Building');
  return flatsWithOccupancy(ctx.societyId, buildingId);
}

/* ---- Public (registration dropdowns). Only expose approved societies. ---- */
async function assertApproved(societyId) {
  const society = await societyRepo.findById(societyId);
  if (!society || society.status !== 'APPROVED') throw AppError.notFound('Society not found');
}

async function publicBuildings(societyId) {
  await assertApproved(societyId);
  return buildingRepo.find(societyId, {}, { sort: { name: 1 }, select: 'name' });
}

async function publicFlats(societyId, buildingId) {
  await assertApproved(societyId);
  await buildingRepo.findByIdOrFail(societyId, buildingId, 'Building');
  return flatsWithOccupancy(societyId, buildingId);
}

module.exports = {
  generateFlatNumbers,
  assertBuildings,
  list,
  create,
  addFlats,
  listFlats,
  publicBuildings,
  publicFlats,
};
