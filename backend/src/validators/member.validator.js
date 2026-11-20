const { z, mobile, pagination, objectId } = require('./common');
const { family, emergencyContact } = require('./auth.validator');

const listQuery = z.object({
  status: z.enum(['PENDING', 'ACTIVE', 'REJECTED', 'SUSPENDED']).optional(),
  buildingId: objectId.optional(),
  q: z.string().trim().max(60).optional(),
  ...pagination,
});

const review = z
  .object({
    decision: z.enum(['APPROVE', 'REJECT']),
    reason: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.decision !== 'REJECT' || v.reason, {
    path: ['reason'],
    message: 'Reason is required to reject',
  });

const updateProfile = z
  .object({
    mobile: mobile.optional(),
    family: family.optional(),
    emergencyContact: emergencyContact.optional(),
  })
  .refine((v) => v.mobile || v.family || v.emergencyContact, { message: 'Nothing to update' });

module.exports = { listQuery, review, updateProfile };
