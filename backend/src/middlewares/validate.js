const AppError = require('../utils/AppError');

/** validate({ body, query, params }) with zod schemas; replaces req parts with the parsed (stripped, coerced) data. */
const validate = (schemas) => (req, _res, next) => {
  for (const part of ['params', 'query', 'body']) {
    if (schemas[part]) {
      const result = schemas[part].safeParse(req[part] ?? {});
      if (!result.success) {
        const details = result.error.issues.map((i) => ({
          field: i.path.join('.'),
          message: i.message,
        }));
        return next(AppError.badRequest('Validation failed', details, 'VALIDATION_ERROR'));
      }
      req[part] = result.data;
    }
  }
  return next();
};

module.exports = validate;
