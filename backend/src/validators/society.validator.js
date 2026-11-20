const { z, objectId, mobile } = require('./common');

const adminStatus = z
  .object({
    status: z.enum(['APPROVED', 'REJECTED']),
    reason: z.string().trim().max(300).optional(),
  })
  .refine((v) => v.status !== 'REJECTED' || v.reason, {
    path: ['reason'],
    message: 'Reason is required to reject',
  });

const adminListQuery = z.object({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).optional() });

const bankDetails = z.object({
  accountName: z.string().trim().min(2).max(100),
  accountNumber: z.string().regex(/^\d{9,18}$/, 'Account number must be 9-18 digits'),
  ifsc: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code'),
  bankName: z.string().trim().min(2).max(80),
  upiId: z
    .string()
    .trim()
    .regex(/^[\w.-]{2,}@[a-zA-Z]{2,}$/, 'Invalid UPI id')
    .optional(),
});

const building = z.object({
  name: z.string().trim().min(1).max(40),
  floors: z.coerce.number().int().min(1).max(100).optional(),
});

const flats = z
  .object({
    numbers: z.array(z.string().trim().min(1).max(10)).min(1).max(500).optional(),
    floors: z.coerce.number().int().min(1).max(60).optional(),
    flatsPerFloor: z.coerce.number().int().min(1).max(20).optional(),
  })
  .refine((v) => v.numbers || (v.floors && v.flatsPerFloor), {
    message: 'Provide either "numbers" or both "floors" and "flatsPerFloor"',
  });

const emergencyService = z.object({
  title: z.string().trim().min(2).max(80),
  category: z
    .enum(['SECURITY', 'MEDICAL', 'FIRE', 'POLICE', 'PLUMBER', 'ELECTRICIAN', 'LIFT', 'OTHER'])
    .default('OTHER'),
  phone: z
    .string()
    .trim()
    .regex(/^(?:[6-9]\d{9}|\d{3,5})$/, 'Enter a 10-digit mobile or a short emergency number'),
  buildingId: objectId.optional(),
});

const emergencyQuery = z.object({ buildingId: objectId.optional() });
const publicFlatsParams = z.object({ societyId: objectId, buildingId: objectId });
const publicBuildingsParams = z.object({ societyId: objectId });

module.exports = {
  adminStatus,
  adminListQuery,
  bankDetails,
  building,
  flats,
  emergencyService,
  emergencyQuery,
  publicFlatsParams,
  publicBuildingsParams,
  mobile,
};
