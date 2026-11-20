const { User } = require('../models');
const TenantRepository = require('./tenant.repository');
const { isValidId } = require('./tenant.repository');

class UserRepository extends TenantRepository {
  constructor() {
    super(User);
  }

  /* ---- Global lookups (auth only). They bypass the tenant guard on purpose. ---- */

  async findByLogin(login) {
    const value = String(login).toLowerCase().trim();
    return User.findOne({ $or: [{ email: value }, { username: value }] })
      .select('+passwordHash')
      .skipTenant()
      .lean();
  }

  async findByIdGlobal(id) {
    return isValidId(id) ? User.findById(id).skipTenant().lean() : null;
  }

  async emailOrUsernameTaken(email, username) {
    const or = [{ email: String(email).toLowerCase() }];
    if (username) or.push({ username: String(username).toLowerCase() });
    return Boolean(await User.exists({ $or: or }).skipTenant());
  }

  async createGlobal(data) {
    const doc = await User.create(data);
    return doc.toObject();
  }

  async updateByIdGlobal(id, update) {
    return User.findByIdAndUpdate(id, update, { new: true }).skipTenant().lean();
  }

  async deleteByIdGlobal(id) {
    return User.findByIdAndDelete(id).skipTenant();
  }

  async findPlatformAdmins() {
    return User.find({ role: 'PLATFORM_ADMIN', status: 'ACTIVE' }).skipTenant().lean();
  }
}

module.exports = new UserRepository();
