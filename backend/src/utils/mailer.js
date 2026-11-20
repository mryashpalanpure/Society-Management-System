const nodemailer = require('nodemailer');
const env = require('../config/env');
const logger = require('./logger');

let transporter;

function getTransporter() {
  if (transporter) return transporter;
  transporter = env.SMTP_HOST
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      })
    : nodemailer.createTransport({ jsonTransport: true }); // dev: no SMTP, mail is only logged
  return transporter;
}

/** Sends one email. Never throws: a mail failure must not break the business flow. */
async function sendMail({ to, subject, text }) {
  if (!to) return false;
  try {
    await getTransporter().sendMail({ from: env.MAIL_FROM, to, subject, text });
    if (!env.SMTP_HOST) logger.info(`[mail:dev] to=${to} subject="${subject}"`);
    return true;
  } catch (err) {
    logger.error('Email failed', err.message);
    return false;
  }
}

module.exports = { sendMail };
