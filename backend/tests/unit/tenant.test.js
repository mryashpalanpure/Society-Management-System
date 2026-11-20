const mongoose = require('mongoose');
const { Building, Flat, User, Payment } = require('../../src/models');
const TenantRepository = require('../../src/repositories/tenant.repository');
const { buildingRepo, userRepo } = require('../../src/repositories');
const { makeSociety, makeMember } = require('../helpers/factories');

const oid = () => new mongoose.Types.ObjectId();

describe('tenant guard (schema plugin)', () => {
  it.each([
    ['find', () => Building.find({})],
    ['findOne', () => Building.findOne({ name: 'A1' })],
    ['findById', () => Building.findById(oid())],
    ['countDocuments', () => Building.countDocuments({})],
    ['updateOne', () => Building.updateOne({ name: 'A1' }, { floors: 3 })],
    ['updateMany', () => Building.updateMany({}, { floors: 3 })],
    ['deleteMany', () => Building.deleteMany({})],
    ['deleteOne', () => Building.deleteOne({ name: 'x' })],
    ['findOneAndUpdate', () => Building.findOneAndUpdate({ name: 'x' }, { floors: 2 })],
    ['findOneAndDelete', () => Building.findOneAndDelete({ name: 'x' })],
    ['aggregate', () => Building.aggregate([{ $group: { _id: null } }])],
    ['aggregate without $match', () => Building.aggregate([])],
  ])('refuses %s without societyId', async (_name, run) => {
    await expect(run()).rejects.toThrow(/Tenant guard/);
  });

  it('refuses a null societyId filter', async () => {
    await expect(Flat.find({ societyId: null })).rejects.toThrow(/Tenant guard/);
  });

  it('accepts queries that carry societyId (also inside $and)', async () => {
    const s = await makeSociety();
    expect(await Building.find({ societyId: s.society._id })).toHaveLength(2);
    expect(
      await Building.find({ $and: [{ name: 'A1' }, { societyId: s.society._id }] }),
    ).toHaveLength(1);
    expect(
      await Building.aggregate([{ $match: { societyId: s.society._id } }, { $count: 'n' }]),
    ).toEqual([{ n: 2 }]);
  });

  it('skipTenant() is the explicit, greppable opt-out', async () => {
    await makeSociety();
    expect(await Building.find({}).skipTenant()).toHaveLength(2);
    expect(await User.countDocuments({}).skipTenant()).toBe(1);
  });

  it('a document cannot be saved without a societyId (except platform users)', async () => {
    await expect(Building.create({ name: 'Orphan' })).rejects.toThrow(/societyId/);
    await expect(Payment.create({})).rejects.toThrow();
  });
});

describe('TenantRepository', () => {
  it('scope() rejects a missing tenant', () => {
    expect(() => buildingRepo.scope(undefined, {})).toThrow(/Tenant context missing/);
    expect(() => buildingRepo.scope('', {})).toThrow();
  });

  it('a caller supplied societyId can never override the real tenant', async () => {
    const a = await makeSociety();
    const b = await makeSociety();
    const found = await buildingRepo.find(a.society._id, { societyId: b.society._id });
    expect(found.length).toBe(2);
    expect(found.every((x) => String(x.societyId) === String(a.society._id))).toBe(true);
    const created = await buildingRepo.create(a.society._id, {
      name: 'Forced',
      societyId: b.society._id,
    });
    expect(String(created.societyId)).toBe(String(a.society._id));
  });

  it('findById / updateById / deleteById are tenant-bound and tolerate invalid ids', async () => {
    const a = await makeSociety();
    const b = await makeSociety();
    const foreign = b.buildings.A1;
    expect(await buildingRepo.findById(a.society._id, foreign._id)).toBeNull();
    expect(await buildingRepo.updateById(a.society._id, foreign._id, { floors: 9 })).toBeNull();
    expect(await buildingRepo.deleteById(a.society._id, foreign._id)).toBeNull();
    expect((await Building.findOne({ _id: foreign._id, societyId: b.society._id })).floors).toBe(2);
    expect(await buildingRepo.findById(a.society._id, 'not-an-id')).toBeNull();
    expect(await buildingRepo.findById(a.society._id, '123456789012')).toBeNull(); // 12-char string is not an ObjectId
    expect(await buildingRepo.updateById(a.society._id, 'bad', {})).toBeNull();
    expect(await buildingRepo.deleteById(a.society._id, 'bad')).toBeNull();
    await expect(
      buildingRepo.findByIdOrFail(a.society._id, foreign._id, 'Building'),
    ).rejects.toMatchObject({ statusCode: 404 });
  });

  it('count / exists / updateMany / deleteMany / aggregate stay inside the tenant', async () => {
    const a = await makeSociety();
    const b = await makeSociety();
    expect(await buildingRepo.count(a.society._id)).toBe(2);
    expect(await buildingRepo.exists(a.society._id, { name: 'A1' })).toBe(true);
    expect(await buildingRepo.exists(a.society._id, { _id: b.buildings.A1._id })).toBe(false);
    expect(await buildingRepo.updateMany(a.society._id, {}, { floors: 7 })).toBe(2);
    expect(await Building.countDocuments({ societyId: b.society._id, floors: 7 })).toBe(0);
    const agg = await buildingRepo.aggregate(a.society._id, [
      { $group: { _id: null, n: { $sum: 1 } } },
    ]);
    expect(agg[0].n).toBe(2);
    expect(await buildingRepo.deleteMany(a.society._id, {})).toBe(2);
    expect(await Building.countDocuments({ societyId: b.society._id })).toBe(2);
  });

  it('populate is tenant-matched, so a poisoned reference resolves to null instead of foreign data', async () => {
    const a = await makeSociety();
    const b = await makeSociety();
    const m = await makeMember(a);
    await User.updateOne(
      { _id: m.user._id, societyId: a.society._id },
      { buildingId: b.buildings.A1._id },
    );
    const [row] = await userRepo.find(
      a.society._id,
      { _id: m.user._id },
      { populate: [{ path: 'buildingId', select: 'name' }] },
    );
    expect(row.buildingId).toBeNull();
  });

  it('exports id helpers', () => {
    expect(TenantRepository.isValidId(String(oid()))).toBe(true);
    expect(TenantRepository.isValidId('zzz')).toBe(false);
    expect(String(TenantRepository.toId(String(oid())))).toHaveLength(24);
  });
});

describe('global user lookups', () => {
  it('findByLogin matches e-mail or username, case-insensitively, and returns the hash only here', async () => {
    const s = await makeSociety();
    expect((await userRepo.findByLogin(s.secretary.email.toUpperCase())).passwordHash).toBeTruthy();
    expect(await userRepo.findByLogin(s.secretary.username)).toBeTruthy();
    expect(await userRepo.findByLogin('nobody')).toBeNull();
    expect(await userRepo.findByIdGlobal('bad')).toBeNull();
    expect(await userRepo.emailOrUsernameTaken('x@y.com', s.secretary.username)).toBe(true);
    expect(await userRepo.emailOrUsernameTaken('x@y.com')).toBe(false);
    expect(
      (await userRepo.find(s.society._id, { _id: s.secretary._id }))[0].passwordHash,
    ).toBeUndefined();
    expect(await userRepo.findPlatformAdmins()).toEqual([]);
    const updated = await userRepo.updateByIdGlobal(s.secretary._id, { name: 'Renamed' });
    expect(updated.name).toBe('Renamed');
    await userRepo.deleteByIdGlobal(s.secretary._id);
    expect(await userRepo.findByIdGlobal(s.secretary._id)).toBeNull();
    expect(Flat).toBeTruthy();
  });
});
