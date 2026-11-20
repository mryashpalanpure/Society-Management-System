const AppError = require('../utils/AppError');
const { fail } = require('../utils/response');
const logger = require('../utils/logger');
const env = require('../config/env');

const notFound = (req, _res, next) =>
  next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`, 'ROUTE_NOT_FOUND'));

/** Maps any thrown error to the standard failure envelope. */

const errorHandler = (err, req, res, _next) => {
  if (err instanceof AppError) return fail(res, err.statusCode, err.code, err.message, err.details);
  if (err.code === 11000)
    return fail(res, 409, 'DUPLICATE', 'A record with the same unique value already exists');
  if (err.name === 'CastError') return fail(res, 400, 'INVALID_ID', 'Invalid identifier');
  if (err.name === 'ValidationError') return fail(res, 400, 'VALIDATION_ERROR', err.message);
  if (err.type === 'entity.parse.failed')
    return fail(res, 400, 'INVALID_JSON', 'Malformed JSON body');
  if (err.type === 'entity.too.large')
    return fail(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body too large');

  logger.error(`${req.method} ${req.originalUrl}`, err);
  return fail(res, 500, 'INTERNAL_ERROR', env.isProd ? 'Something went wrong' : err.message);
};

module.exports = { notFound, errorHandler };
