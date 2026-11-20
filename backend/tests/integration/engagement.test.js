const { api, auth, makeSociety, makeMember } = require('../helpers/factories');
const { sendMail } = require('../../src/utils/mailer');
const { sendPush } = require('../../src/utils/push');
const { Notification, PushSubscription, Poll } = require('../../src/models');

const sub = (n = 1) => ({
  endpoint: `https://push.example.com/send/${n}`,
  keys: { p256dh: 'p'.repeat(20), auth: 'a'.repeat(10) },
});
const post = (s, body) => api().post('/api/v1/announcements').set(auth(s.token)).send(body);

describe('announcements and notification fan-out', () => {
  it('whole-society notice reaches every ACTIVE resident via in-app, email and push', async () => {
    const s = await makeSociety();
    const a = await makeMember(s, { building: 'A1', flatIndex: 0 });
    const b = await makeMember(s, { building: 'A2', flatIndex: 0 });
    await makeMember(s, { building: 'A2', flatIndex: 1, status: 'PENDING' });
    await api().post('/api/v1/notifications/push/subscribe').set(auth(a.token)).send(sub(1));
    await api().post('/api/v1/notifications/push/subscribe').set(auth(b.token)).send(sub(2));
    sendMail.mockClear();

    const res = await post(s, { title: 'Water supply cut', body: 'No water tomorrow 10am-2pm' });
    expect(res.status).toBe(201);
    expect(res.body.data.delivery).toEqual({ inApp: 2, emailed: 2, pushed: 2 });
    expect(sendMail).toHaveBeenCalledTimes(2);
    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ to: a.user.email, subject: '[SocietyHub] Water supply cut' }),
    );
    expect(sendPush).toHaveBeenCalledTimes(2);
    expect(sendPush).toHaveBeenCalledWith(
      expect.objectContaining({ endpoint: sub(1).endpoint }),
      expect.objectContaining({ title: 'Water supply cut', type: 'ANNOUNCEMENT' }),
    );
    expect(
      await Notification.countDocuments({ societyId: s.society._id, type: 'ANNOUNCEMENT' }),
    ).toBe(2);
  });

  it('building-targeted notice only reaches and is only visible to that building', async () => {
    const s = await makeSociety();
    const a1 = await makeMember(s, { building: 'A1' });
    const a2 = await makeMember(s, { building: 'A2' });
    const res = await post(s, {
      title: 'A1 lift service',
      body: 'Lift is closed',
      buildingIds: [String(s.buildings.A1._id)],
    });
    expect(res.body.data.delivery.inApp).toBe(1);
    await post(s, { title: 'Everyone', body: 'Society wide' });

    const titles = async (token) =>
      (await api().get('/api/v1/announcements').set(auth(token))).body.data
        .map((x) => x.title)
        .sort();
    expect(await titles(a1.token)).toEqual(['A1 lift service', 'Everyone']);
    expect(await titles(a2.token)).toEqual(['Everyone']);
    expect(await titles(s.token)).toEqual(['A1 lift service', 'Everyone']);
    expect(
      await Notification.countDocuments({
        societyId: s.society._id,
        userId: a2.user._id,
        type: 'ANNOUNCEMENT',
      }),
    ).toBe(1);
  });

  it('one failing email does not stop the others', async () => {
    const s = await makeSociety();
    await makeMember(s, { building: 'A1', flatIndex: 0 });
    await makeMember(s, { building: 'A1', flatIndex: 1 });
    sendMail.mockRejectedValueOnce(new Error('smtp down'));
    const res = await post(s, { title: 'Hello all', body: 'Testing resilience' });
    expect(res.status).toBe(201);
    expect(res.body.data.delivery).toMatchObject({ inApp: 2, emailed: 1 });
  });

  it('removes expired push subscriptions (410 Gone)', async () => {
    const s = await makeSociety();
    const a = await makeMember(s);
    await api().post('/api/v1/notifications/push/subscribe').set(auth(a.token)).send(sub(9));
    sendPush.mockResolvedValueOnce('gone');
    await post(s, { title: 'Hello all', body: 'Anyone there?' });
    expect(await PushSubscription.countDocuments({ societyId: s.society._id })).toBe(0);
  });

  it('supports events and validates input', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const event = await post(s, {
      title: 'Holi party',
      body: 'Colours in the garden',
      kind: 'EVENT',
      eventDate: '2026-03-14T10:00:00Z',
    });
    expect(event.status).toBe(201);
    expect(event.body.data.kind).toBe('EVENT');
    expect((await post(s, { title: 'Holi party', body: 'Colours', kind: 'EVENT' })).status).toBe(
      400,
    );
    expect((await post(s, { title: 'x', body: 'y' })).status).toBe(400);
    expect(
      (
        await post(s, {
          title: 'Valid',
          body: 'Valid body',
          buildingIds: ['64b000000000000000000009'],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api()
          .post('/api/v1/announcements')
          .set(auth(m.token))
          .send({ title: 'Nope', body: 'Members cannot' })
      ).status,
    ).toBe(403);
    expect(
      (await api().post('/api/v1/announcements').send({ title: 'Nope', body: 'Anonymous' })).status,
    ).toBe(401);
  });

  it('paginates announcements', async () => {
    const s = await makeSociety();
    for (let i = 0; i < 3; i += 1) {
      await post(s, { title: `Notice ${i}`, body: 'Body text' });
    }
    const res = await api().get('/api/v1/announcements?limit=2').set(auth(s.token));
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta).toMatchObject({ total: 3, totalPages: 2 });
    expect(res.body.data[0].title).toBe('Notice 2');
  });
});

describe('notifications inbox + push subscription', () => {
  it('lists, counts unread, marks one and all as read; only the owner can mark', async () => {
    const s = await makeSociety();
    const a = await makeMember(s, { flatIndex: 0 });
    const b = await makeMember(s, { flatIndex: 1 });
    await post(s, { title: 'One', body: 'First notice' });
    await post(s, { title: 'Two', body: 'Second notice' });

    const list = await api().get('/api/v1/notifications').set(auth(a.token));
    expect(list.body.data.unread).toBe(2);
    expect(list.body.data.items).toHaveLength(2);
    const id = list.body.data.items[0]._id;
    expect((await api().patch(`/api/v1/notifications/${id}/read`).set(auth(b.token))).status).toBe(
      404,
    );
    expect(
      (await api().patch(`/api/v1/notifications/${id}/read`).set(auth(a.token))).body.data.readAt,
    ).toBeTruthy();
    expect(
      (await api().get('/api/v1/notifications?unread=true').set(auth(a.token))).body.data.items,
    ).toHaveLength(1);
    const all = await api().post('/api/v1/notifications/read-all').set(auth(a.token));
    expect(all.body.data.modified).toBe(1);
    expect((await api().get('/api/v1/notifications').set(auth(a.token))).body.data.unread).toBe(0);
    expect((await api().get('/api/v1/notifications').set(auth(b.token))).body.data.unread).toBe(2); // b untouched
  });

  it('subscribe is idempotent, unsubscribe removes, bad payload rejected, key endpoint answers', async () => {
    const s = await makeSociety();
    const a = await makeMember(s);
    await api().post('/api/v1/notifications/push/subscribe').set(auth(a.token)).send(sub(1));
    await api().post('/api/v1/notifications/push/subscribe').set(auth(a.token)).send(sub(1));
    expect(await PushSubscription.countDocuments({ societyId: s.society._id })).toBe(1);
    expect(
      (
        await api()
          .post('/api/v1/notifications/push/subscribe')
          .set(auth(a.token))
          .send({ endpoint: 'x' })
      ).status,
    ).toBe(400);
    const un = await api()
      .post('/api/v1/notifications/push/unsubscribe')
      .set(auth(a.token))
      .send({ endpoint: sub(1).endpoint, keys: sub(1).keys });
    expect(un.body.data.subscribed).toBe(false);
    expect(await PushSubscription.countDocuments({ societyId: s.society._id })).toBe(0);
    const key = await api().get('/api/v1/notifications/push/public-key').set(auth(a.token));
    expect(key.body.data).toHaveProperty('publicKey');
  });
});

describe('complaints', () => {
  const raise = (m, body = {}) =>
    api()
      .post('/api/v1/complaints')
      .set(auth(m.token))
      .send({
        title: 'Water leakage',
        description: 'Leak in the parking area',
        category: 'WATER',
        ...body,
      });

  it('member raises a complaint and the secretary is notified; secretary cannot raise one', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const res = await raise(m);
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ status: 'OPEN', category: 'WATER' });
    expect(String(res.body.data.buildingId)).toBe(String(s.buildings.A1._id));
    expect(
      await Notification.countDocuments({
        societyId: s.society._id,
        userId: s.secretary._id,
        type: 'COMPLAINT',
      }),
    ).toBe(1);
    expect(
      (
        await api()
          .post('/api/v1/complaints')
          .set(auth(s.token))
          .send({ title: 'abc', description: 'abcdef' })
      ).status,
    ).toBe(403);
    expect((await raise(m, { title: 'x' })).status).toBe(400);
  });

  it('members only see their own complaints; secretary sees all and can filter', async () => {
    const s = await makeSociety();
    const a = await makeMember(s, { flatIndex: 0 });
    const b = await makeMember(s, { flatIndex: 1 });
    await raise(a, { title: 'Complaint from A' });
    const second = await raise(b, { title: 'Complaint from B' });
    expect(
      (await api().get('/api/v1/complaints').set(auth(a.token))).body.data.map((c) => c.title),
    ).toEqual(['Complaint from A']);
    const all = await api().get('/api/v1/complaints').set(auth(s.token));
    expect(all.body.data).toHaveLength(2);
    expect(all.body.data[0].userId.name).toBeTruthy();
    await api()
      .patch(`/api/v1/complaints/${second.body.data._id}/status`)
      .set(auth(s.token))
      .send({ status: 'IN_PROGRESS' });
    expect(
      (await api().get('/api/v1/complaints?status=IN_PROGRESS').set(auth(s.token))).body.data,
    ).toHaveLength(1);
  });

  it('follows the status flow, notifies the owner and blocks illegal jumps', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    const id = (await raise(m)).body.data._id;
    const move = (status, token = s.token) =>
      api().patch(`/api/v1/complaints/${id}/status`).set(auth(token)).send({ status });

    expect((await move('RESOLVED')).status).toBe(400); // OPEN -> RESOLVED not allowed
    expect((await move('OPEN')).status).toBe(400); // same state
    expect((await move('IN_PROGRESS')).body.data.status).toBe('IN_PROGRESS');
    expect((await move('RESOLVED', m.token)).status).toBe(403);
    expect((await move('RESOLVED')).body.data.status).toBe('RESOLVED');
    expect((await move('OPEN')).body.data.status).toBe('OPEN'); // reopen
    await move('IN_PROGRESS');
    await move('RESOLVED');
    expect((await move('CLOSED')).body.data.status).toBe('CLOSED');
    const reopen = await move('OPEN');
    expect(reopen.status).toBe(400);
    expect(reopen.body.error.code).toBe('INVALID_TRANSITION');
    expect(
      await Notification.countDocuments({
        societyId: s.society._id,
        userId: m.user._id,
        type: 'COMPLAINT',
      }),
    ).toBeGreaterThanOrEqual(5);
  });

  it('allows comments from the owner and the secretary, not from other members or on closed tickets', async () => {
    const s = await makeSociety();
    const a = await makeMember(s, { flatIndex: 0 });
    const b = await makeMember(s, { flatIndex: 1 });
    const id = (await raise(a)).body.data._id;
    const comment = (token, text = 'Any update?') =>
      api().post(`/api/v1/complaints/${id}/comments`).set(auth(token)).send({ text });

    const byOwner = await comment(a.token);
    expect(byOwner.status).toBe(200);
    expect(byOwner.body.data.comments[0]).toMatchObject({
      text: 'Any update?',
      userName: a.user.name,
    });
    expect((await comment(s.token, 'Plumber is coming')).body.data.comments).toHaveLength(2);
    expect((await comment(b.token)).status).toBe(404);
    expect((await comment(a.token, '')).status).toBe(400);
    expect(
      await Notification.countDocuments({
        societyId: s.society._id,
        userId: a.user._id,
        title: 'New comment on a complaint',
      }),
    ).toBe(1);

    await api()
      .patch(`/api/v1/complaints/${id}/status`)
      .set(auth(s.token))
      .send({ status: 'CLOSED' });
    expect((await comment(a.token)).status).toBe(409);
  });
});

describe('polls', () => {
  const create = (s, body = {}) =>
    api()
      .post('/api/v1/polls')
      .set(auth(s.token))
      .send({
        question: 'Paint colour for the lobby?',
        options: ['White', 'Beige', 'Grey'],
        closesAt: new Date(Date.now() + 86400000).toISOString(),
        ...body,
      });
  const vote = (token, pollId, optionId) =>
    api().post(`/api/v1/polls/${pollId}/vote`).set(auth(token)).send({ optionId });

  it('secretary creates, residents vote once, results aggregate', async () => {
    const s = await makeSociety();
    const a = await makeMember(s, { flatIndex: 0 });
    const b = await makeMember(s, { flatIndex: 1 });
    const created = await create(s);
    expect(created.status).toBe(201);
    expect(created.body.data.totalVotes).toBe(0);
    const poll = created.body.data;
    expect(await Notification.countDocuments({ societyId: s.society._id, type: 'POLL' })).toBe(2);

    const first = await vote(a.token, poll._id, poll.options[0]._id);
    expect(first.status).toBe(200);
    expect(first.body.data.myVote).toBe(poll.options[0]._id);
    expect(first.body.data.totalVotes).toBe(1);
    const dup = await vote(a.token, poll._id, poll.options[1]._id);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('ALREADY_VOTED');
    await vote(b.token, poll._id, poll.options[0]._id);
    await vote(s.token, poll._id, poll.options[2]._id);

    const list = await api().get('/api/v1/polls').set(auth(a.token));
    expect(list.body.data[0].options.map((o) => o.votes)).toEqual([2, 0, 1]);
    expect(list.body.data[0]).toMatchObject({
      totalVotes: 3,
      closed: false,
      myVote: poll.options[0]._id,
    });
    expect((await api().get('/api/v1/polls').set(auth(b.token))).body.data[0].myVote).toBe(
      poll.options[0]._id,
    );
  });

  it('validates polls and restricts creation', async () => {
    const s = await makeSociety();
    const m = await makeMember(s);
    expect((await create(s, { options: ['only one'] })).status).toBe(400);
    expect((await create(s, { options: Array(7).fill('x') })).status).toBe(400);
    expect((await create(s, { closesAt: new Date(Date.now() - 1000).toISOString() })).status).toBe(
      400,
    );
    expect((await create(s, { buildingIds: ['64b000000000000000000009'] })).status).toBe(400);
    expect(
      (
        await api()
          .post('/api/v1/polls')
          .set(auth(m.token))
          .send({ question: 'Can I?', options: ['a', 'b'], closesAt: '2030-01-01' })
      ).status,
    ).toBe(403);
  });

  it('rejects invalid options and closed polls', async () => {
    const s = await makeSociety();
    const a = await makeMember(s);
    const poll = (await create(s)).body.data;
    expect((await vote(a.token, poll._id, '64b000000000000000000009')).status).toBe(400);
    expect((await vote(a.token, poll._id, 'nope')).status).toBe(400);
    expect((await vote(a.token, '64b000000000000000000009', poll.options[0]._id)).status).toBe(404);
    await Poll.updateOne(
      { _id: poll._id, societyId: s.society._id },
      { closesAt: new Date(Date.now() - 1000) },
    );
    const closed = await vote(a.token, poll._id, poll.options[0]._id);
    expect(closed.status).toBe(409);
    expect(closed.body.error.code).toBe('POLL_CLOSED');
    expect((await api().get('/api/v1/polls').set(auth(a.token))).body.data[0].closed).toBe(true);
  });

  it('building-targeted polls are invisible and closed to other buildings', async () => {
    const s = await makeSociety();
    const a1 = await makeMember(s, { building: 'A1' });
    const a2 = await makeMember(s, { building: 'A2' });
    const poll = (await create(s, { buildingIds: [String(s.buildings.A1._id)] })).body.data;
    expect((await api().get('/api/v1/polls').set(auth(a1.token))).body.data).toHaveLength(1);
    expect((await api().get('/api/v1/polls').set(auth(a2.token))).body.data).toHaveLength(0);
    expect((await vote(a2.token, poll._id, poll.options[0]._id)).status).toBe(403);
    expect((await vote(a1.token, poll._id, poll.options[0]._id)).status).toBe(200);
    expect(
      await Notification.countDocuments({
        societyId: s.society._id,
        userId: a2.user._id,
        type: 'POLL',
      }),
    ).toBe(0);
  });
});
