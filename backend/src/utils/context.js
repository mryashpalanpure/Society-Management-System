/** Request -> service context. Services never see `req`; tenancy comes only from here. */
const ctx = (req) => ({
  societyId: req.user.societyId,
  user: req.user,
});

module.exports = { ctx };
