/* eslint-disable no-console */
const silent = process.env.NODE_ENV === 'test';
const log =
  (level) =>
  (...args) => {
    if (!silent) console[level](`[${new Date().toISOString()}] [${level.toUpperCase()}]`, ...args);
  };

module.exports = { info: log('log'), warn: log('warn'), error: log('error') };
