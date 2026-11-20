const cron = require('node-cron');
const env = require('../config/env');
const logger = require('../utils/logger');
const { runDailySweep } = require('../services/reminder.service');

/** Starts the scheduled jobs (called from server.js, never from tests). */
function startJobs() {
  if (!env.CRON_ENABLED) return null;
  if (!cron.validate(env.CRON_SCHEDULE))
    throw new Error(`Invalid CRON_SCHEDULE: ${env.CRON_SCHEDULE}`);
  const task = cron.schedule(env.CRON_SCHEDULE, async () => {
    try {
      logger.info('Overdue sweep finished', await runDailySweep());
    } catch (err) {
      logger.error('Overdue sweep crashed', err.message);
    }
  });
  logger.info(`Cron scheduled: ${env.CRON_SCHEDULE}`);
  return task;
}

module.exports = { startJobs };
