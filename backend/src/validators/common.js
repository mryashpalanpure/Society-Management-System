const { z } = require('zod');
const { PASSWORD_REGEX, PASSWORD_MESSAGE } = require('../utils/password');

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const idParam = z.object({ id: objectId });

/** Indian mobile: 10 digits starting with 6-9 */
const mobile = z
  .string()
  .trim()
  .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number');
const password = z.string().regex(PASSWORD_REGEX, PASSWORD_MESSAGE);
const email = z.string().trim().toLowerCase().email('Enter a valid email');
const name = (label = 'Name', max = 80) =>
  z.string().trim().min(2, `${label} is too short`).max(max);
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be YYYY-MM');

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

const buildingIds = z.array(objectId).max(50).optional();

module.exports = {
  z,
  objectId,
  idParam,
  mobile,
  password,
  email,
  name,
  month,
  pagination,
  buildingIds,
};
