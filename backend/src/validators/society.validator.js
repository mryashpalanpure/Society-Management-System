const { z, objectId, mobile } = require('./common');

const bankDetails = z.object({
  accountName: z.string().trim().min(2).max(100),
  accountNumber: z.string().trim().regex(/^\d{9,18}$/, 'Account number must be 9-18 digits'),
  ifsc: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, 'Invalid IFSC code'),
  bankName: z.string().trim().min(2).max(80),
  upiId: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined)
    .refine((v) => !v || /^[\w.-]{2,}@[a-zA-Z0-9.-]{2,}$/.test(v), 'Invalid UPI id'),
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

module.exports = {
  bankDetails,
  emergencyService,
  emergencyQuery,
  mobile,
};
