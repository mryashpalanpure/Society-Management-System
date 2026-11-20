const rateLimit = require('express-rate-limit');
const env = require('../config/env');
const { fail } = require('../utils/response');

const createLimiter = ({ windowMs, max }) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, res) =>
      fail(res, 429, 'RATE_LIMITED', 'Too many requests, please try again later'),
  });

const windowMs = env.RATE_LIMIT_WINDOW_MIN * 60 * 1000;
const apiLimiter = createLimiter({ windowMs, max: env.RATE_LIMIT_MAX });
const authLimiter = createLimiter({ windowMs, max: env.AUTH_RATE_LIMIT_MAX });

module.exports = { createLimiter, apiLimiter, authLimiter };
