const logger = require('./logger');

/**
 * SMS gateway placeholder. Plug MSG91 / Twilio / Fast2SMS here.
 * In development the OTP is only logged to the console.
 */
async function sendSms(mobile, text) {
  logger.info(`[sms:dev] to=${mobile} text="${text}"`);
  return true;
}

module.exports = { sendSms };
