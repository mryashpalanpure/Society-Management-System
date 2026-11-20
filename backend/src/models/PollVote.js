const { Schema, model } = require('mongoose');
const tenantPlugin = require('./tenant.plugin');

/** Votes are a separate collection (unbounded growth) with a unique (poll, user) index = one vote each. */
const pollVoteSchema = new Schema(
  {
    pollId: { type: Schema.Types.ObjectId, ref: 'Poll', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    optionId: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true },
);
pollVoteSchema.plugin(tenantPlugin);
pollVoteSchema.index({ societyId: 1, pollId: 1, userId: 1 }, { unique: true });

module.exports = model('PollVote', pollVoteSchema);
