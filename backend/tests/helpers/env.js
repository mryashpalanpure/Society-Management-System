// Runs before any module is loaded: gives the app a valid test configuration.
Object.assign(process.env, {
  NODE_ENV: 'test',
  JWT_ACCESS_SECRET: 'test-access-secret-test-access-secret-123',
  JWT_REFRESH_SECRET: 'test-refresh-secret-test-refresh-secret-12',
  BCRYPT_ROUNDS: '4',
  CRON_ENABLED: 'false',
  RATE_LIMIT_MAX: '100000',
  AUTH_RATE_LIMIT_MAX: '100000',
  UPLOAD_DIR: require('path').join(require('os').tmpdir(), 'societyhub-test-uploads'),
  CLIENT_URL: 'http://localhost:5173',
  VAPID_PUBLIC_KEY: '',
  VAPID_PRIVATE_KEY: '',
});
