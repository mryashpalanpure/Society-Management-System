const { auditRepo } = require('../repositories');
const { parsePagination, pageMeta } = require('../utils/pagination');
const logger = require('../utils/logger');

/** Records a secretary/admin action. Failures never block the action itself. */
async function record(ctx, action, entity, entityId, meta = undefined) {
  try {
    await auditRepo.create(ctx.societyId, {
      actorId: ctx.user.id,
      actorName: ctx.user.name,
      action,
      entity,
      entityId,
      meta,
    });
  } catch (err) {
    logger.error('Audit log failed', err.message);
  }
}

async function list(ctx, query) {
  const { page, limit, skip } = parsePagination(query);
  const [items, total] = await Promise.all([
    auditRepo.find(ctx.societyId, {}, { sort: { createdAt: -1 }, skip, limit }),
    auditRepo.count(ctx.societyId),
  ]);
  return { items, meta: pageMeta(total, page, limit) };
}

module.exports = { record, list };
