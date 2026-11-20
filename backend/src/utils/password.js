const bcrypt = require('bcryptjs');
const env = require('../config/env');

/** Password policy: 8-64 chars with lower, upper, digit and special character. */
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/;
const PASSWORD_MESSAGE =
  'Password must be 8-64 characters and include upper, lower case, a number and a special character';

const hashPassword = (plain) => bcrypt.hash(plain, env.BCRYPT_ROUNDS);
const comparePassword = (plain, hash) => bcrypt.compare(plain, hash);

/** Used to burn the same CPU time when a login is unknown (prevents user enumeration by timing). */
const DUMMY_HASH = bcrypt.hashSync('timing-pad', env.BCRYPT_ROUNDS);

module.exports = {
  DUMMY_HASH,
  PASSWORD_REGEX,
  PASSWORD_MESSAGE,
  hashPassword,
  comparePassword,
};
