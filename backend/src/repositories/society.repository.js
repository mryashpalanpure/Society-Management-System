const { Society } = require('../models');
const { isValidId } = require('./tenant.repository');

/** The tenant root is global by nature, so this repository is intentionally not tenant-scoped. */
module.exports = {
  create: async (data) => (await Society.create(data)).toObject(),
  findById: async (id) => (isValidId(id) ? Society.findById(id).lean() : null),
  find: async (filter = {}, sort = { createdAt: -1 }) => Society.find(filter).sort(sort).lean(),
  updateById: async (id, update) =>
    isValidId(id)
      ? Society.findByIdAndUpdate(id, update, { new: true, runValidators: true }).lean()
      : null,
  deleteById: async (id) => Society.findByIdAndDelete(id),
};
