const express = require('express');
const auth = require('../controllers/auth.controller');
const societyCtl = require('../controllers/society.controller');
const memberCtl = require('../controllers/member.controller');
const finance = require('../controllers/finance.controller');
const engage = require('../controllers/engagement.controller');
const { authenticate, authorize, tenantAuth } = require('../middlewares/auth');
const validate = require('../middlewares/validate');
const { uploadSingle } = require('../middlewares/upload');
const { authLimiter } = require('../middlewares/rateLimit');
const v = {
  auth: require('../validators/auth.validator'),
  society: require('../validators/society.validator'),
  member: require('../validators/member.validator'),
  finance: require('../validators/finance.validator'),
  engage: require('../validators/engagement.validator'),
};
const { idParam } = require('../validators/common');

const SEC = authorize('SECRETARY');
const MEM = authorize('MEMBER');
const ANY = authorize('SECRETARY', 'MEMBER');
const ADMIN = authorize('PLATFORM_ADMIN');
const router = express.Router();

/* ---------- Auth ---------- */
const a = express.Router();
a.post(
  '/register-society',
  authLimiter,
  validate({ body: v.auth.registerSociety }),
  auth.registerSociety,
);
a.post(
  '/register',
  authLimiter,
  validate({ body: v.auth.registerResident }),
  auth.registerResident,
);
a.post('/login', authLimiter, validate({ body: v.auth.login }), auth.login);
a.post('/refresh', authLimiter, validate({ body: v.auth.refresh }), auth.refresh);
a.post('/logout', validate({ body: v.auth.refresh }), auth.logout);
a.get('/me', authenticate, auth.me);
a.post('/otp/send', authLimiter, validate({ body: v.auth.otpSend }), auth.sendOtp);
a.post('/otp/verify', authLimiter, validate({ body: v.auth.otpVerify }), auth.verifyOtp);
router.use('/auth', a);

/* ---------- Public lookups for the registration form ---------- */
router.get('/public/societies', societyCtl.publicSocieties);
router.get(
  '/public/societies/:societyId/buildings',
  validate({ params: v.society.publicBuildingsParams }),
  societyCtl.publicBuildings,
);
router.get(
  '/public/societies/:societyId/buildings/:buildingId/flats',
  validate({ params: v.society.publicFlatsParams }),
  societyCtl.publicFlats,
);

/* ---------- Platform admin ---------- */
router.get(
  '/admin/societies',
  authenticate,
  ADMIN,
  validate({ query: v.society.adminListQuery }),
  societyCtl.adminList,
);
router.patch(
  '/admin/societies/:id/status',
  authenticate,
  ADMIN,
  validate({ params: idParam, body: v.society.adminStatus }),
  societyCtl.adminSetStatus,
);

/* ---------- Everything below is tenant-scoped (authenticated + approved society) ---------- */
router.get('/society', tenantAuth, ANY, societyCtl.getMine);
router.put(
  '/society/bank-details',
  tenantAuth,
  SEC,
  uploadSingle('qr'),
  validate({ body: v.society.bankDetails }),
  societyCtl.updateBankDetails,
);

router.get('/buildings', tenantAuth, ANY, societyCtl.listBuildings);
router.post(
  '/buildings',
  tenantAuth,
  SEC,
  validate({ body: v.society.building }),
  societyCtl.createBuilding,
);
router.post(
  '/buildings/:id/flats',
  tenantAuth,
  SEC,
  validate({ params: idParam, body: v.society.flats }),
  societyCtl.addFlats,
);
router.get(
  '/buildings/:id/flats',
  tenantAuth,
  SEC,
  validate({ params: idParam }),
  societyCtl.listFlats,
);

router.get('/members', tenantAuth, ANY, validate({ query: v.member.listQuery }), memberCtl.list);
router.patch(
  '/members/me',
  tenantAuth,
  MEM,
  validate({ body: v.member.updateProfile }),
  memberCtl.updateMe,
);
router.get('/members/:id', tenantAuth, SEC, validate({ params: idParam }), memberCtl.getOne);
router.patch(
  '/members/:id/review',
  tenantAuth,
  SEC,
  validate({ params: idParam, body: v.member.review }),
  memberCtl.review,
);

router.get(
  '/emergency',
  tenantAuth,
  ANY,
  validate({ query: v.society.emergencyQuery }),
  societyCtl.listEmergency,
);
router.post(
  '/emergency',
  tenantAuth,
  SEC,
  validate({ body: v.society.emergencyService }),
  societyCtl.createEmergency,
);
router.delete(
  '/emergency/:id',
  tenantAuth,
  SEC,
  validate({ params: idParam }),
  societyCtl.removeEmergency,
);

router.get('/collections', tenantAuth, ANY, finance.listCollections);
router.post(
  '/collections',
  tenantAuth,
  SEC,
  validate({ body: v.finance.collection }),
  finance.createCollection,
);
router.get('/collections/defaulters', tenantAuth, SEC, finance.defaulters);
router.get(
  '/collections/:id',
  tenantAuth,
  ANY,
  validate({ params: idParam }),
  finance.getCollection,
);
router.get(
  '/collections/:id/payments',
  tenantAuth,
  SEC,
  validate({ params: idParam, query: v.finance.paymentListQuery }),
  finance.collectionPayments,
);
router.get(
  '/collections/:id/export',
  tenantAuth,
  SEC,
  validate({ params: idParam }),
  finance.exportCollection,
);

router.get('/payments/mine', tenantAuth, MEM, finance.myPayments);
router.post(
  '/payments/:id/submit',
  tenantAuth,
  MEM,
  uploadSingle('screenshot', { required: true }),
  validate({ params: idParam, body: v.finance.paymentSubmit }),
  finance.submitPayment,
);
router.patch(
  '/payments/:id/verify',
  tenantAuth,
  SEC,
  validate({ params: idParam, body: v.finance.paymentVerify }),
  finance.verifyPayment,
);
router.get(
  '/payments/:id/receipt',
  tenantAuth,
  ANY,
  validate({ params: idParam }),
  finance.receipt,
);

router.get(
  '/expenses',
  tenantAuth,
  ANY,
  validate({ query: v.finance.expenseQuery }),
  finance.listExpenses,
);
router.post(
  '/expenses',
  tenantAuth,
  SEC,
  uploadSingle('bill'),
  validate({ body: v.finance.expense }),
  finance.createExpense,
);
router.delete(
  '/expenses/:id',
  tenantAuth,
  SEC,
  validate({ params: idParam }),
  finance.removeExpense,
);
router.get(
  '/reports/monthly',
  tenantAuth,
  ANY,
  validate({ query: v.finance.reportQuery }),
  finance.monthlyReport,
);

router.get(
  '/announcements',
  tenantAuth,
  ANY,
  validate({ query: v.engage.auditQuery }),
  engage.listAnnouncements,
);
router.post(
  '/announcements',
  tenantAuth,
  SEC,
  validate({ body: v.engage.announcement }),
  engage.createAnnouncement,
);

router.get(
  '/notifications',
  tenantAuth,
  ANY,
  validate({ query: v.engage.notificationQuery }),
  engage.listNotifications,
);
router.post('/notifications/read-all', tenantAuth, ANY, engage.markAllRead);
router.get('/notifications/push/public-key', tenantAuth, ANY, engage.vapidKey);
router.post(
  '/notifications/push/subscribe',
  tenantAuth,
  ANY,
  validate({ body: v.engage.pushSubscription }),
  engage.subscribePush,
);
router.post(
  '/notifications/push/unsubscribe',
  tenantAuth,
  ANY,
  validate({ body: v.engage.pushSubscription.pick({ endpoint: true }) }),
  engage.unsubscribePush,
);
router.patch(
  '/notifications/:id/read',
  tenantAuth,
  ANY,
  validate({ params: idParam }),
  engage.markRead,
);

router.get(
  '/complaints',
  tenantAuth,
  ANY,
  validate({ query: v.engage.complaintQuery }),
  engage.listComplaints,
);
router.post(
  '/complaints',
  tenantAuth,
  MEM,
  validate({ body: v.engage.complaint }),
  engage.createComplaint,
);
router.patch(
  '/complaints/:id/status',
  tenantAuth,
  SEC,
  validate({ params: idParam, body: v.engage.complaintStatus }),
  engage.complaintStatus,
);
router.post(
  '/complaints/:id/comments',
  tenantAuth,
  ANY,
  validate({ params: idParam, body: v.engage.comment }),
  engage.complaintComment,
);

router.get('/polls', tenantAuth, ANY, engage.listPolls);
router.post('/polls', tenantAuth, SEC, validate({ body: v.engage.poll }), engage.createPoll);
router.post(
  '/polls/:id/vote',
  tenantAuth,
  ANY,
  validate({ params: idParam, body: v.engage.vote }),
  engage.vote,
);

router.get(
  '/audit-logs',
  tenantAuth,
  SEC,
  validate({ query: v.engage.auditQuery }),
  engage.auditLogs,
);
router.get('/files/*', tenantAuth, ANY, engage.download);

module.exports = router;
