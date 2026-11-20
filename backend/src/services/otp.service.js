const crypto = require('crypto');
const env = require('../config/env');
const AppError = require('../utils/AppError');
const { otpRepo } = require('../repositories');
const { sendSms } = require('../utils/sms');
const { sha256, signOtpProof } = require('../utils/tokens');

const OTP_TTL_MS = 5 * 60 * 1000;
const COOLDOWN_MS = 30 * 1000;
const MAX_ATTEMPTS = 5;

const hashOtp = (mobile, code) => sha256(`${mobile}:${code}`);
const safeEqual = (a, b) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

async function sendOtp(mobile) {
  const existing = await otpRepo.find(mobile);
  if (existing && Date.now() - new Date(existing.createdAt).getTime() < COOLDOWN_MS) {
    throw new AppError(429, 'Please wait 30 seconds before requesting another OTP', 'OTP_COOLDOWN');
  }
  const code = String(crypto.randomInt(100000, 1000000));
  await otpRepo.replace(mobile, hashOtp(mobile, code), new Date(Date.now() + OTP_TTL_MS));
  await sendSms(mobile, `Your SocietyHub verification code is ${code}. It expires in 5 minutes.`);
  // Outside production the code is returned so the flow can be tested without an SMS gateway.
  return env.isProd ? { sent: true } : { sent: true, devOtp: code };
}

async function verifyOtp(mobile, code) {
  const record = await otpRepo.find(mobile);
  if (!record) throw AppError.badRequest('OTP expired or not requested', undefined, 'OTP_INVALID');
  if (record.attempts >= MAX_ATTEMPTS) {
    await otpRepo.remove(mobile);
    throw AppError.badRequest(
      'Too many wrong attempts. Request a new OTP',
      undefined,
      'OTP_LOCKED',
    );
  }
  if (!safeEqual(hashOtp(mobile, code), record.codeHash)) {
    await otpRepo.addAttempt(record._id);
    throw AppError.badRequest('Incorrect OTP', undefined, 'OTP_INVALID');
  }
  await otpRepo.remove(mobile);
  return { otpToken: signOtpProof(mobile) };
}

module.exports = { sendOtp, verifyOtp };
