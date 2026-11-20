/** Strips secrets from a user document before it leaves the service layer. */
function toPublicUser(user) {
  if (!user) return user;
  const { passwordHash, __v, ...rest } = user.toObject ? user.toObject() : user;
  return rest;
}

const idOf = (v) => (v && v._id ? String(v._id) : v ? String(v) : null);

module.exports = { toPublicUser, idOf };
