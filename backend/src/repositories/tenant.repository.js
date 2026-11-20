const mongoose = require('mongoose');
const AppError = require('../utils/AppError');

const { ObjectId } = mongoose.Types;
const isValidId = (id) =>
  mongoose.isValidObjectId(id) && String(new ObjectId(String(id))) === String(id);
const toId = (id) => new ObjectId(String(id));

/**
 * Multi-tenancy, layer 1: every method takes `societyId` as its FIRST argument and merges it
 * LAST into the filter, so a client-supplied filter can never override the tenant.
 * Services only talk to repositories, never to models directly.
 */
class TenantRepository {
  constructor(Model) {
    this.Model = Model;
  }

  scope(societyId, filter = {}) {
    if (!societyId) throw new AppError(500, 'Tenant context missing', 'TENANT_MISSING');
    return { ...filter, societyId: toId(societyId) };
  }

  /** Populate with an automatic tenant `match`, because populate runs its own (guarded) query. */
  withPopulate(query, societyId, populate = []) {
    populate.forEach((p) => {
      const opts = typeof p === 'string' ? { path: p } : p;
      query.populate({ ...opts, match: { ...(opts.match || {}), societyId: toId(societyId) } });
    });
    return query;
  }

  async find(societyId, filter = {}, { sort, skip, limit, select, populate } = {}) {
    const query = this.Model.find(this.scope(societyId, filter));
    if (select) query.select(select);
    if (sort) query.sort(sort);
    if (skip) query.skip(skip);
    if (limit) query.limit(limit);
    this.withPopulate(query, societyId, populate);
    return query.lean();
  }

  async findOne(societyId, filter = {}, { select, populate } = {}) {
    const query = this.Model.findOne(this.scope(societyId, filter));
    if (select) query.select(select);
    this.withPopulate(query, societyId, populate);
    return query.lean();
  }

  async findById(societyId, id, options = {}) {
    if (!isValidId(id)) return null;
    return this.findOne(societyId, { _id: id }, options);
  }

  async findByIdOrFail(societyId, id, label = 'Resource', options = {}) {
    const doc = await this.findById(societyId, id, options);
    if (!doc) throw AppError.notFound(`${label} not found`);
    return doc;
  }

  async count(societyId, filter = {}) {
    return this.Model.countDocuments(this.scope(societyId, filter));
  }

  async exists(societyId, filter = {}) {
    return Boolean(await this.Model.exists(this.scope(societyId, filter)));
  }

  async create(societyId, data) {
    const doc = await this.Model.create({ ...data, societyId: toId(societyId) });
    return doc.toObject();
  }

  async createMany(societyId, items) {
    const withTenant = items.map((i) => ({ ...i, societyId: toId(societyId) }));
    // No `lean` here: it would skip Mongoose casting and store ids as plain strings.
    const docs = await this.Model.insertMany(withTenant, { ordered: false });
    return docs.map((d) => d.toObject());
  }

  async updateById(societyId, id, update, { returnNew = true } = {}) {
    if (!isValidId(id)) return null;
    return this.Model.findOneAndUpdate(this.scope(societyId, { _id: id }), update, {
      new: returnNew,
      runValidators: true,
    }).lean();
  }

  async updateMany(societyId, filter, update) {
    const res = await this.Model.updateMany(this.scope(societyId, filter), update);
    return res.modifiedCount;
  }

  async deleteById(societyId, id) {
    if (!isValidId(id)) return null;
    return this.Model.findOneAndDelete(this.scope(societyId, { _id: id })).lean();
  }

  async deleteMany(societyId, filter = {}) {
    const res = await this.Model.deleteMany(this.scope(societyId, filter));
    return res.deletedCount;
  }

  /** Pipelines always start with a tenant $match (also enforced by the schema plugin). */
  async aggregate(societyId, pipeline = []) {
    return this.Model.aggregate([{ $match: { societyId: toId(societyId) } }, ...pipeline]);
  }
}

module.exports = TenantRepository;
module.exports.toId = toId;
module.exports.isValidId = isValidId;
