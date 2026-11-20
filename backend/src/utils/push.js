const webpush = require('web-push');
const env = require('../config/env');
const logger = require('./logger');

let configured = false;

const isPushEnabled = () => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);

function configure() {
  if (configured || !isPushEnabled()) return;
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  configured = true;
}

/**
 * Sends a web-push message.
 * Returns 'sent' | 'gone' (subscription expired, caller should delete it) | 'failed' | 'disabled'.
 */
async function sendPush(subscription, payload) {
  if (!isPushEnabled()) return 'disabled';
  configure();
  try {
    await webpush.sendNotification(
      { endpoint: subscription.endpoint, keys: subscription.keys },
      JSON.stringify(payload),
    );
    return 'sent';
  } catch (err) {
    if (err.statusCode === 404 || err.statusCode === 410) return 'gone';
    logger.error('Push failed', err.message);
    return 'failed';
  }
}

module.exports = { sendPush, isPushEnabled };
