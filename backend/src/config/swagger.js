const bearer = [{ bearerAuth: [] }];
const op = (summary, { tag, secured = true, roles } = {}) => ({
  summary: roles ? `${summary} (${roles})` : summary,
  tags: [tag],
  ...(secured ? { security: bearer } : {}),
  responses: {
    200: { description: 'OK (envelope: { success, data, meta? })' },
    400: { description: 'Validation error' },
    401: { description: 'Unauthenticated' },
    403: { description: 'Forbidden' },
  },
});

/** OpenAPI 3 description, served at /api/docs. */
module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'SocietyHub API',
    version: '1.0.0',
    description: 'Multi-tenant residential society management API',
  },
  servers: [{ url: '/api/v1' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
  },
  paths: {
    '/auth/register-society': {
      post: op('Register a society + secretary', { tag: 'Auth', secured: false }),
    },
    '/auth/register': {
      post: op('Register a resident (activated immediately)', { tag: 'Auth', secured: false }),
    },
    '/auth/login': {
      post: op('Login with email/username + password', { tag: 'Auth', secured: false }),
    },
    '/auth/refresh': { post: op('Rotate refresh token', { tag: 'Auth', secured: false }) },
    '/auth/logout': { post: op('Revoke refresh token', { tag: 'Auth', secured: false }) },
    '/auth/me': { get: op('Current user', { tag: 'Auth' }) },
    '/public/societies': { get: op('Registered societies', { tag: 'Public', secured: false }) },
    '/admin/societies': { get: op('List societies', { tag: 'Admin', roles: 'PLATFORM_ADMIN' }) },
    '/society': { get: op('My society', { tag: 'Society' }) },
    '/society/bank-details': {
      put: op('Bank details + UPI QR (multipart)', { tag: 'Society', roles: 'SECRETARY' }),
    },
    '/buildings': {
      get: op('Buildings', { tag: 'Buildings' }),
    },
    '/members': {
      get: op('Directory (full for secretary, limited for members)', { tag: 'Members' }),
    },
    '/members/me': {
      patch: op('Update own family / contacts', { tag: 'Members', roles: 'MEMBER' }),
    },
    '/members/{id}': { get: op('Member detail', { tag: 'Members', roles: 'SECRETARY' }) },
    '/emergency': {
      get: op('Emergency directory', { tag: 'Emergency' }),
      post: op('Add emergency number', { tag: 'Emergency', roles: 'SECRETARY' }),
    },
    '/emergency/contacts': {
      get: op('Resident emergency contacts shared across the society', { tag: 'Emergency' }),
    },
    '/collections': {
      get: op('Collections', { tag: 'Collections' }),
      post: op('Create collection', { tag: 'Collections', roles: 'SECRETARY' }),
    },
    '/collections/defaulters': {
      get: op('Defaulter list', { tag: 'Collections', roles: 'SECRETARY' }),
    },
    '/collections/{id}': { get: op('Collection + bank details', { tag: 'Collections' }) },
    '/collections/{id}/payments': {
      get: op('Per-flat payments', { tag: 'Collections', roles: 'SECRETARY' }),
    },
    '/collections/{id}/export': {
      get: op('CSV export', { tag: 'Collections', roles: 'SECRETARY' }),
    },
    '/payments/mine': { get: op('My flat payments', { tag: 'Payments', roles: 'MEMBER' }) },
    '/payments/{id}/submit': {
      post: op('Submit payment proof (marks PAID and generates receipt)', {
        tag: 'Payments',
        roles: 'MEMBER',
      }),
    },
    '/payments/{id}/receipt': { get: op('PDF receipt', { tag: 'Payments' }) },
    '/expenses': {
      get: op('Expenses', { tag: 'Expenses' }),
      post: op('Record expense (multipart bill)', { tag: 'Expenses', roles: 'SECRETARY' }),
    },
    '/reports/monthly': { get: op('Monthly income/expense report', { tag: 'Reports' }) },
    '/announcements': {
      get: op('Announcements', { tag: 'Announcements' }),
      post: op('Post announcement', { tag: 'Announcements', roles: 'SECRETARY' }),
    },
    '/notifications': { get: op('My notifications', { tag: 'Notifications' }) },
    '/complaints': {
      get: op('Complaints', { tag: 'Complaints' }),
      post: op('Raise complaint', { tag: 'Complaints', roles: 'MEMBER' }),
    },
    '/audit-logs': { get: op('Audit log', { tag: 'Audit', roles: 'SECRETARY' }) },
    '/files/{key}': { get: op('Download a tenant file', { tag: 'Files' }) },
  },
};
