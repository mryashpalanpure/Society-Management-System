const { z, objectId, buildingIds, pagination } = require('./common');

const announcement = z
  .object({
    title: z.string().trim().min(3).max(150),
    body: z.string().trim().min(3).max(3000),
    kind: z.enum(['NOTICE', 'EVENT']).default('NOTICE'),
    eventDate: z.coerce.date().optional(),
    buildingIds,
  })
  .refine((v) => v.kind !== 'EVENT' || v.eventDate, {
    path: ['eventDate'],
    message: 'Event date is required for events',
  });

const complaint = z.object({
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().min(5).max(2000),
  category: z
    .enum(['WATER', 'ELECTRICITY', 'LIFT', 'SECURITY', 'CLEANING', 'OTHER'])
    .default('OTHER'),
});
const complaintStatus = z.object({ status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']) });
const complaintQuery = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(),
});
const comment = z.object({ text: z.string().trim().min(1).max(1000) });

const poll = z.object({
  question: z.string().trim().min(5).max(200),
  options: z.array(z.string().trim().min(1).max(100)).min(2).max(6),
  closesAt: z.coerce.date(),
  buildingIds,
});
const vote = z.object({ optionId: objectId });

const pushSubscription = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10), auth: z.string().min(5) }),
});

const notificationQuery = z.object({ unread: z.enum(['true', 'false']).optional(), ...pagination });
const auditQuery = z.object({ ...pagination });

module.exports = {
  announcement,
  complaint,
  complaintStatus,
  complaintQuery,
  comment,
  poll,
  vote,
  pushSubscription,
  notificationQuery,
  auditQuery,
};
