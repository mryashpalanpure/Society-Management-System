const { z, objectId, mobile, password, email, name } = require('./common');

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_.]{4,30}$/, 'Username must be 4-30 letters, numbers, dot or underscore');

const registerSociety = z.object({
  society: z.object({
    name: name('Society name', 120),
    address: z.string().trim().min(5).max(300),
    city: name('City', 80),
    state: z.string().trim().max(80).optional(),
    pincode: z
      .string()
      .regex(/^\d{6}$/, 'Pincode must be 6 digits')
      .optional(),
  }),
  secretary: z.object({ name: name(), email, mobile, username, password }),
});

const familyMember = z.object({
  name: name('Member name'),
  age: z.coerce.number().int().min(0).max(120),
  relation: z.string().trim().min(2).max(40),
});

const family = z.object({
  headName: name('Head of family'),
  members: z.array(familyMember).max(15).default([]),
});

const emergencyContact = z.object({
  name: name('Emergency contact name'),
  relation: z.string().trim().min(2).max(40),
  mobile,
});

const registerResident = z
  .object({
    societyId: objectId,
    buildingId: objectId,
    flatId: objectId,
    name: name(),
    email,
    password,
    mobile,
    otpToken: z.string().optional(),
    family,
    emergencyContact,
  })
  .refine((v) => v.emergencyContact.mobile !== v.mobile, {
    path: ['emergencyContact', 'mobile'],
    message: 'Emergency contact must be a different number from your own',
  });

const login = z.object({
  login: z.string().trim().min(3).max(120),
  password: z.string().min(1).max(128),
});
const refresh = z.object({ refreshToken: z.string().min(20) });
const otpSend = z.object({ mobile });
const otpVerify = z.object({ mobile, code: z.string().regex(/^\d{6}$/, 'OTP must be 6 digits') });

module.exports = {
  registerSociety,
  registerResident,
  login,
  refresh,
  otpSend,
  otpVerify,
  family,
  emergencyContact,
};
