const mongoose = require('mongoose');

const GUARDED_QUERY_OPS = [
  'find',
  'findOne',
  'countDocuments',
  'findOneAndUpdate',
  'findOneAndDelete',
  'updateOne',
  'updateMany',
  'deleteOne',
  'deleteMany',
];

function filterHasTenant(filter = {}) {
  if (filter.societyId !== undefined && filter.societyId !== null) return true;
  return Array.isArray(filter.$and) && filter.$and.some((f) => filterHasTenant(f));
}

/**
 * Multi-tenancy, layer 2 (defence in depth).
 * Layer 1 is the TenantRepository that always injects societyId.
 * This plugin adds `societyId` to the schema and REFUSES to run any query/aggregation
 * that does not carry one, so a forgotten filter fails loudly instead of leaking data.
 * Global lookups (login, cron) must opt out explicitly with `.skipTenant()`.
 */
function tenantPlugin(schema, { required = true } = {}) {
  schema.add({
    societyId: { type: mongoose.Schema.Types.ObjectId, ref: 'Society', required, index: true },
  });

  schema.query.skipTenant = function skipTenant() {
    this._skipTenant = true;
    return this;
  };

  schema.pre(GUARDED_QUERY_OPS, { document: false, query: true }, function guard() {
    if (this._skipTenant) return;
    if (!filterHasTenant(this.getFilter())) {
      throw new Error(`Tenant guard: ${this.model.modelName}.${this.op} without societyId`);
    }
  });

  schema.pre('aggregate', function guardAggregate() {
    const first = this.pipeline()[0];
    if (!first || !first.$match || !filterHasTenant(first.$match)) {
      throw new Error(
        `Tenant guard: ${this.model().modelName}.aggregate must start with $match on societyId`,
      );
    }
  });
}

module.exports = tenantPlugin;
