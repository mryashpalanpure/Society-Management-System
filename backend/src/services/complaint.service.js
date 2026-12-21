const AppError = require('../utils/AppError');
const { complaintRepo, userRepo } = require('../repositories');
const audit = require('./audit.service');
const notifications = require('./notification.service');

/** Allowed status flow. CLOSED is terminal. */
const TRANSITIONS = {
  OPEN: ['IN_PROGRESS', 'CLOSED'],
  IN_PROGRESS: ['RESOLVED', 'OPEN'],
  RESOLVED: ['CLOSED', 'OPEN'],
  CLOSED: [],
};

const ROLE_LABELS = {
  SECRETARY: 'Secretary',
  MEMBER: 'Flat Owner',
};

const POPULATE = [
  { path: 'userId', select: 'name role' },
  { path: 'buildingId', select: 'name' },
  { path: 'comments.userId', select: 'name role' },
];

function formatComplaint(doc) {
  if (!doc) return doc;
  const owner = doc.userId && typeof doc.userId === 'object' ? doc.userId : null;
  const comments = (doc.comments || []).map((c) => {
    const author = c.userId && typeof c.userId === 'object' ? c.userId : null;
    return {
      userId: author ? author._id : c.userId,
      userName: author?.name || c.userName,
      userRole: author?.role || c.userRole || null,
      text: c.text,
      at: c.at,
    };
  });
  return {
    ...doc,
    userName: owner?.name || null,
    userRole: owner?.role || null,
    comments,
  };
}

async function create(ctx, body) {
  const complaint = await complaintRepo.create(ctx.societyId, {
    ...body,
    userId: ctx.user.id,
    buildingId: ctx.user.buildingId || undefined,
  });
  const secretaries = await notifications.secretariesOf(ctx.societyId);
  await notifications.fanOut(ctx.societyId, secretaries, {
    title: 'New complaint',
    body: `${ctx.user.name}: ${complaint.title}`,
    type: 'COMPLAINT',
    refId: complaint._id,
  });
  return complaint;
}

async function list(ctx, { status } = {}) {
  const filter = { ...(status ? { status } : {}) };
  const docs = await complaintRepo.find(ctx.societyId, filter, {
    sort: { createdAt: -1 },
    populate: POPULATE,
  });
  return docs.map(formatComplaint);
}

async function loadAccessible(ctx, id) {
  const complaint = await complaintRepo.findById(ctx.societyId, id);
  if (!complaint) throw AppError.notFound('Complaint not found');
  return complaint;
}

async function updateStatus(ctx, id, { status }) {
  const complaint = await loadAccessible(ctx, id);
  if (!TRANSITIONS[complaint.status].includes(status)) {
    throw AppError.badRequest(
      `Cannot move a complaint from ${complaint.status} to ${status}`,
      undefined,
      'INVALID_TRANSITION',
    );
  }
  const updated = await complaintRepo.updateById(ctx.societyId, id, { $set: { status } });
  await audit.record(ctx, 'COMPLAINT_STATUS_CHANGED', 'Complaint', complaint._id, {
    from: complaint.status,
    to: status,
  });
  const owner = await userRepo.findById(ctx.societyId, complaint.userId, { select: 'name email' });
  if (owner) {
    await notifications.fanOut(ctx.societyId, [owner], {
      title: 'Complaint update',
      body: `"${complaint.title}" is now ${status.replace('_', ' ').toLowerCase()}.`,
      type: 'COMPLAINT',
      refId: complaint._id,
    });
  }
  return updated;
}

async function addComment(ctx, id, { text }) {
  const complaint = await loadAccessible(ctx, id);
  if (complaint.status === 'CLOSED')
    throw AppError.conflict('This complaint is closed', 'INVALID_STATE');
  const updated = await complaintRepo.updateById(ctx.societyId, id, {
    $push: {
      comments: {
        userId: ctx.user.id,
        userName: ctx.user.name,
        userRole: ctx.user.role,
        text,
        at: new Date(),
      },
    },
  });
  const roleLabel = ROLE_LABELS[ctx.user.role] || '';
  const authorDisplay = roleLabel ? `${roleLabel} ${ctx.user.name}` : ctx.user.name;
  const [owner, secretaries] = await Promise.all([
    userRepo.findById(ctx.societyId, complaint.userId, { select: 'name email' }),
    notifications.secretariesOf(ctx.societyId),
  ]);
  const seen = new Set([ctx.user.id]);
  const targets = [];
  for (const user of [owner, ...secretaries]) {
    if (user && !seen.has(String(user._id))) {
      seen.add(String(user._id));
      targets.push(user);
    }
  }
  await notifications.fanOut(ctx.societyId, targets, {
    title: 'New comment on a complaint',
    body: `${authorDisplay}: ${text.slice(0, 120)}`,
    type: 'COMPLAINT',
    refId: complaint._id,
  });
  const populated = await complaintRepo.findById(ctx.societyId, updated._id, {
    populate: POPULATE,
  });
  return formatComplaint(populated || updated);
}

module.exports = { TRANSITIONS, create, list, updateStatus, addComment };
