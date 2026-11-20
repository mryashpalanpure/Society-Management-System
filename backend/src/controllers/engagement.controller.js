const path = require('path');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { ok, created } = require('../utils/response');
const { ctx } = require('../utils/context');
const announcements = require('../services/announcement.service');
const notifications = require('../services/notification.service');
const complaints = require('../services/complaint.service');
const polls = require('../services/poll.service');
const audit = require('../services/audit.service');
const files = require('../services/file.service');

const CONTENT_TYPES = {
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

exports.createAnnouncement = asyncHandler(async (req, res) =>
  created(res, await announcements.create(ctx(req), req.body)),
);
exports.listAnnouncements = asyncHandler(async (req, res) => {
  const { items, meta } = await announcements.list(ctx(req), req.query);
  return ok(res, items, meta);
});

exports.listNotifications = asyncHandler(async (req, res) => {
  const { items, meta, unread } = await notifications.list(ctx(req), req.query);
  return ok(res, { items, unread }, meta);
});
exports.markRead = asyncHandler(async (req, res) =>
  ok(res, await notifications.markRead(ctx(req), req.params.id)),
);
exports.markAllRead = asyncHandler(async (req, res) =>
  ok(res, await notifications.markAllRead(ctx(req))),
);
exports.vapidKey = asyncHandler(async (_req, res) => ok(res, notifications.vapidPublicKey()));
exports.subscribePush = asyncHandler(async (req, res) =>
  ok(res, await notifications.subscribePush(ctx(req), req.body)),
);
exports.unsubscribePush = asyncHandler(async (req, res) =>
  ok(res, await notifications.unsubscribePush(ctx(req), req.body.endpoint)),
);

exports.createComplaint = asyncHandler(async (req, res) =>
  created(res, await complaints.create(ctx(req), req.body)),
);
exports.listComplaints = asyncHandler(async (req, res) =>
  ok(res, await complaints.list(ctx(req), req.query)),
);
exports.complaintStatus = asyncHandler(async (req, res) =>
  ok(res, await complaints.updateStatus(ctx(req), req.params.id, req.body)),
);
exports.complaintComment = asyncHandler(async (req, res) =>
  ok(res, await complaints.addComment(ctx(req), req.params.id, req.body)),
);

exports.createPoll = asyncHandler(async (req, res) =>
  created(res, await polls.create(ctx(req), req.body)),
);
exports.listPolls = asyncHandler(async (req, res) => ok(res, await polls.list(ctx(req))));
exports.vote = asyncHandler(async (req, res) =>
  ok(res, await polls.vote(ctx(req), req.params.id, req.body)),
);

exports.auditLogs = asyncHandler(async (req, res) => {
  const { items, meta } = await audit.list(ctx(req), req.query);
  return ok(res, items, meta);
});

exports.download = asyncHandler(async (req, res) => {
  const key = req.params[0];
  if (!key) throw AppError.badRequest('File key required');
  const result = await files.open(ctx(req), key);
  if (result.redirectUrl) return res.redirect(result.redirectUrl);
  res.setHeader(
    'Content-Type',
    CONTENT_TYPES[path.extname(key).toLowerCase()] || 'application/octet-stream',
  );
  res.setHeader('Cache-Control', 'private, max-age=300');
  return result.stream.pipe(res);
});
