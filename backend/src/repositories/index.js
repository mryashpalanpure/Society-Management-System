const models = require('../models');
const TenantRepository = require('./tenant.repository');

/** One tenant-scoped repository instance per tenant model. */
const make = (name) => new TenantRepository(models[name]);

module.exports = {
  societyRepo: require('./society.repository'),
  userRepo: require('./user.repository'),
  ...require('./auth.repository'),
  buildingRepo: make('Building'),
  flatRepo: make('Flat'),
  collectionRepo: make('Collection'),
  paymentRepo: make('Payment'),
  expenseRepo: make('Expense'),
  announcementRepo: make('Announcement'),
  notificationRepo: make('Notification'),
  pushRepo: make('PushSubscription'),
  complaintRepo: make('Complaint'),
  pollRepo: make('Poll'),
  pollVoteRepo: make('PollVote'),
  emergencyRepo: make('EmergencyService'),
  auditRepo: make('AuditLog'),
};
