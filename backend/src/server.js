const env = require('./config/env');
const { connectDb } = require('./config/db');
const { createApp } = require('./app');
const { startJobs } = require('./jobs');
const logger = require('./utils/logger');

async function main() {
  await connectDb();
  const app = createApp();
  startJobs();
  const server = app.listen(env.PORT, () => {
    logger.info(`SocietyHub API listening on http://localhost:${env.PORT}  (docs: /api/docs)`);
  });

  const shutdown = (signal) => {
    logger.info(`${signal} received, shutting down`);
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.error('Failed to start', err);
  process.exit(1);
});
