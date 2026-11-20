const AppError = require('../utils/AppError');
const { pollRepo, pollVoteRepo } = require('../repositories');
const audit = require('./audit.service');
const notifications = require('./notification.service');
const { assertBuildings } = require('./building.service');

const isEligible = (poll, user) =>
  user.role !== 'MEMBER' ||
  poll.buildingIds.length === 0 ||
  poll.buildingIds.some((b) => String(b) === user.buildingId);

async function withResults(ctx, polls) {
  if (!polls.length) return [];
  const ids = polls.map((p) => p._id);
  const [counts, mine] = await Promise.all([
    pollVoteRepo.aggregate(ctx.societyId, [
      { $match: { pollId: { $in: ids } } },
      { $group: { _id: { p: '$pollId', o: '$optionId' }, votes: { $sum: 1 } } },
    ]),
    pollVoteRepo.find(ctx.societyId, { pollId: { $in: ids }, userId: ctx.user.id }),
  ]);
  const votes = new Map(counts.map((c) => [`${c._id.p}:${c._id.o}`, c.votes]));
  const myVotes = new Map(mine.map((v) => [String(v.pollId), String(v.optionId)]));
  const now = Date.now();
  return polls.map((p) => {
    const options = p.options.map((o) => ({
      _id: o._id,
      text: o.text,
      votes: votes.get(`${p._id}:${o._id}`) || 0,
    }));
    return {
      ...p,
      options,
      totalVotes: options.reduce((s, o) => s + o.votes, 0),
      myVote: myVotes.get(String(p._id)) || null,
      closed: new Date(p.closesAt).getTime() <= now,
    };
  });
}

async function create(ctx, body) {
  if (body.closesAt.getTime() <= Date.now())
    throw AppError.badRequest('Closing time must be in the future');
  const buildingIds = await assertBuildings(ctx.societyId, body.buildingIds);
  const poll = await pollRepo.create(ctx.societyId, {
    question: body.question,
    options: body.options.map((text) => ({ text })),
    closesAt: body.closesAt,
    buildingIds,
    createdBy: ctx.user.id,
  });
  await audit.record(ctx, 'POLL_CREATED', 'Poll', poll._id, { question: poll.question });
  const recipients = await notifications.recipientsForBuildings(ctx.societyId, buildingIds);
  await notifications.fanOut(ctx.societyId, recipients, {
    title: 'New poll',
    body: poll.question,
    type: 'POLL',
    refId: poll._id,
  });
  return (await withResults(ctx, [poll]))[0];
}

async function list(ctx) {
  const polls = await pollRepo.find(ctx.societyId, {}, { sort: { createdAt: -1 } });
  return withResults(
    ctx,
    polls.filter((p) => isEligible(p, ctx.user)),
  );
}

async function vote(ctx, id, { optionId }) {
  const poll = await pollRepo.findByIdOrFail(ctx.societyId, id, 'Poll');
  if (!isEligible(poll, ctx.user))
    throw AppError.forbidden('This poll is not open to your building');
  if (new Date(poll.closesAt).getTime() <= Date.now())
    throw AppError.conflict('This poll is closed', 'POLL_CLOSED');
  if (!poll.options.some((o) => String(o._id) === optionId))
    throw AppError.badRequest('Invalid option');
  try {
    await pollVoteRepo.create(ctx.societyId, { pollId: poll._id, userId: ctx.user.id, optionId });
  } catch (err) {
    if (err.code === 11000)
      throw AppError.conflict('You have already voted in this poll', 'ALREADY_VOTED');
    throw err;
  }
  return (await withResults(ctx, [poll]))[0];
}

module.exports = { create, list, vote };
