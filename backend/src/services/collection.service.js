const AppError = require('../utils/AppError');
const { toCsv } = require('../utils/csv');
const {
  collectionRepo,
  paymentRepo,
  buildingRepo,
  flatRepo,
  userRepo,
  societyRepo,
} = require('../repositories');
const { toId } = require('../repositories/tenant.repository');
const audit = require('./audit.service');
const notifications = require('./notification.service');
const { normalizeWholeSocietyBuildingIds, appliesToBuilding } = require('./building.service');
const { idOf } = require('./serializers');

const STATUSES = ['PENDING', 'PAID', 'OVERDUE'];
const PAYMENT_POPULATE = [
  { path: 'flatId', select: 'number' },
  { path: 'buildingId', select: 'name' },
  { path: 'userId', select: 'name mobile' },
];

async function create(ctx, body) {
  const buildingIds = await normalizeWholeSocietyBuildingIds(ctx.societyId, body.buildingIds);
  const flats = await flatRepo.find(
    ctx.societyId,
    buildingIds.length ? { buildingId: { $in: buildingIds } } : {},
    {
      select: 'buildingId',
    },
  );
  if (!flats.length)
    throw AppError.badRequest(
      'No registered flats found yet. Residents must register their flat first.',
    );

  const collection = await collectionRepo.create(ctx.societyId, {
    ...body,
    buildingIds,
    createdBy: ctx.user.id,
  });
  // One payment row per applicable flat: this is the per-flat PENDING/PAID/OVERDUE status.
  await paymentRepo.createMany(
    ctx.societyId,
    flats.map((f) => ({
      collectionId: collection._id,
      buildingId: f.buildingId,
      flatId: f._id,
      amount: collection.amount,
      dueDate: collection.dueDate,
    })),
  );

  await audit.record(ctx, 'COLLECTION_CREATED', 'Collection', collection._id, {
    title: collection.title,
    flats: flats.length,
  });
  const recipients = await notifications.recipientsForBuildings(ctx.societyId, buildingIds);
  await notifications.fanOut(ctx.societyId, recipients, {
    title: `New collection: ${collection.title}`,
    body: `Rs. ${collection.amount} due by ${collection.dueDate.toISOString().slice(0, 10)}`,
    type: 'COLLECTION',
    refId: collection._id,
  });
  return { ...collection, flatCount: flats.length };
}

async function statsByCollection(societyId) {
  const rows = await paymentRepo.aggregate(societyId, [
    {
      $group: {
        _id: { c: '$collectionId', s: '$status' },
        count: { $sum: 1 },
        amount: { $sum: '$amount' },
      },
    },
  ]);
  const stats = new Map();
  rows.forEach(({ _id, count, amount }) => {
    const key = String(_id.c);
    const entry = stats.get(key) || {
      total: 0,
      collectedAmount: 0,
      byStatus: Object.fromEntries(STATUSES.map((s) => [s, 0])),
    };
    entry.byStatus[_id.s] = count;
    entry.total += count;
    if (_id.s === 'PAID') entry.collectedAmount += amount;
    stats.set(key, entry);
  });
  return stats;
}

const myPaymentView = (p) => p && { _id: p._id, status: p.status, amount: p.amount };

/** Backfills missing payment rows for a flat so newly registered owners see earlier society-wide collections. */
async function ensureFlatPayments(societyId, buildingId, flatId) {
  if (!societyId || !buildingId || !flatId) return;
  const bId = toId(buildingId);
  const fId = toId(flatId);
  const [buildings, allCollections] = await Promise.all([
    buildingRepo.find(societyId, {}, { select: 'createdAt' }),
    collectionRepo.find(societyId, {}),
  ]);
  const targetBuilding = buildings.find((b) => String(b._id) === String(bId));
  const collections = allCollections.filter((c) => appliesToBuilding(c, buildings, targetBuilding));
  if (!collections.length) return;
  const existing = await paymentRepo.find(societyId, { flatId: fId }, { select: 'collectionId' });
  const have = new Set(existing.map((p) => String(p.collectionId)));
  const missing = collections.filter((c) => !have.has(String(c._id)));
  if (!missing.length) return;
  const now = Date.now();
  try {
    await paymentRepo.createMany(
      societyId,
      missing.map((c) => ({
        collectionId: c._id,
        buildingId: bId,
        flatId: fId,
        amount: c.amount,
        dueDate: c.dueDate,
        status: new Date(c.dueDate).getTime() < now ? 'OVERDUE' : 'PENDING',
      })),
    );
  } catch (err) {
    if (err.code !== 11000) throw err;
  }
}

async function list(ctx) {
  const collections = await collectionRepo.find(ctx.societyId, {}, { sort: { dueDate: -1 } });
  if (ctx.user.role === 'SECRETARY') {
    const stats = await statsByCollection(ctx.societyId);
    return collections.map((c) => ({ ...c, stats: stats.get(String(c._id)) || null }));
  }
  await ensureFlatPayments(ctx.societyId, ctx.user.buildingId, ctx.user.flatId);
  const mine = await paymentRepo.find(ctx.societyId, { flatId: ctx.user.flatId });
  const byCollection = new Map(mine.map((p) => [String(p.collectionId), p]));
  return collections
    .filter((c) => byCollection.has(String(c._id)))
    .map((c) => ({ ...c, myPayment: myPaymentView(byCollection.get(String(c._id))) }));
}

async function get(ctx, id) {
  const collection = await collectionRepo.findByIdOrFail(ctx.societyId, id, 'Collection');
  const society = await societyRepo.findById(ctx.societyId);
  const result = {
    ...collection,
    paymentInfo: { bankDetails: society.bankDetails || null, upiQrKey: society.upiQrKey || null },
  };
  if (ctx.user.role === 'SECRETARY') {
    result.stats = (await statsByCollection(ctx.societyId)).get(String(collection._id)) || null;
  } else {
    await ensureFlatPayments(ctx.societyId, ctx.user.buildingId, ctx.user.flatId);
    const mine = await paymentRepo.findOne(ctx.societyId, {
      collectionId: id,
      flatId: toId(ctx.user.flatId),
    });
    if (!mine) throw AppError.notFound('Collection not found'); // not applicable to this flat
    result.myPayment = myPaymentView(mine);
  }
  return result;
}

async function listPayments(ctx, id, { status } = {}) {
  await collectionRepo.findByIdOrFail(ctx.societyId, id, 'Collection');
  const filter = { collectionId: id, ...(status ? { status } : {}) };
  const payments = await paymentRepo.find(ctx.societyId, filter, { populate: PAYMENT_POPULATE });
  return payments
    .map((p) => ({
      ...p,
      flat: p.flatId?.number,
      building: p.buildingId?.name,
      resident: p.userId?.name || null,
      residentMobile: p.userId?.mobile || null,
      flatId: idOf(p.flatId),
      buildingId: idOf(p.buildingId),
      userId: idOf(p.userId),
    }))
    .sort((a, b) =>
      `${a.building}${a.flat}`.localeCompare(`${b.building}${b.flat}`, undefined, {
        numeric: true,
      }),
    );
}

async function exportCsv(ctx, id) {
  const collection = await collectionRepo.findByIdOrFail(ctx.societyId, id, 'Collection');
  const rows = await listPayments(ctx, id);
  const csv = toCsv(rows, [
    { header: 'Building', value: (r) => r.building },
    { header: 'Flat', value: (r) => r.flat },
    { header: 'Resident', value: (r) => r.resident },
    { header: 'Mobile', value: (r) => r.residentMobile },
    { header: 'Amount', value: (r) => r.amount },
    { header: 'Status', value: (r) => r.status },
    { header: 'Method', value: (r) => r.method },
    { header: 'UTR', value: (r) => r.utr },
    { header: 'Submitted at', value: (r) => r.submittedAt },
    { header: 'Paid at', value: (r) => r.verifiedAt },
  ]);
  await audit.record(ctx, 'COLLECTION_EXPORTED', 'Collection', collection._id);
  return { csv, filename: `${collection.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.csv` };
}

/** Flats that still owe money past the due date, grouped per flat with the resident's contact. */
async function defaulters(ctx, now = new Date()) {
  const filter = {
    $or: [{ status: 'OVERDUE' }, { status: 'PENDING', dueDate: { $lt: now } }],
  };
  const payments = await paymentRepo.find(ctx.societyId, filter, {
    populate: [
      { path: 'flatId', select: 'number' },
      { path: 'buildingId', select: 'name' },
      { path: 'collectionId', select: 'title' },
    ],
  });

  const byFlat = new Map();
  payments.forEach((p) => {
    const key = idOf(p.flatId);
    const row = byFlat.get(key) || {
      flatId: key,
      building: p.buildingId?.name,
      flat: p.flatId?.number,
      totalDue: 0,
      items: [],
    };
    row.totalDue += p.amount;
    row.items.push({
      paymentId: p._id,
      collection: p.collectionId?.title,
      amount: p.amount,
      dueDate: p.dueDate,
      status: p.status,
    });
    byFlat.set(key, row);
  });

  const residents = await userRepo.find(
    ctx.societyId,
    { role: 'MEMBER', status: 'ACTIVE', flatId: { $in: [...byFlat.keys()] } },
    { select: 'name mobile flatId' },
  );
  residents.forEach((r) => {
    const row = byFlat.get(String(r.flatId));
    if (row) Object.assign(row, { resident: r.name, mobile: r.mobile });
  });
  return [...byFlat.values()].sort((a, b) => b.totalDue - a.totalDue);
}

module.exports = { create, list, get, listPayments, exportCsv, defaulters, ensureFlatPayments };
