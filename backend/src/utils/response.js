/** One response envelope for the whole API: { success, data, meta } or { success:false, error }. */
const ok = (res, data = null, meta = undefined, status = 200) =>
  res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) });

const created = (res, data) => ok(res, data, undefined, 201);

const fail = (res, status, code, message, details = undefined) =>
  res
    .status(status)
    .json({ success: false, error: { code, message, ...(details ? { details } : {}) } });

module.exports = { ok, created, fail };
