const { api, auth, makeSociety, makeMember } = require('../helpers/factories');
const { sendMail } = require('../../src/utils/mailer');
const { sendPush } = require('../../src/utils/push');
const { Notification, PushSubscription } = require('../../src/models');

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

  it('newly registered residents see notices published before their registration, including missing buildingIds', async () => {
    const s = await makeSociety();
    const otherSociety = await makeSociety({ name: 'Other CHS' });
    await post(s, { title: 'Earlier Notice', body: 'Posted before signup' });
    await post(otherSociety, { title: 'Other Society Notice', body: 'Private' });
    const { Announcement } = require('../../src/models');
    await Announcement.collection.insertOne({
      societyId: s.society._id,
      title: 'Legacy Notice',
      body: 'No buildingIds field',
      kind: 'NOTICE',
      createdBy: s.secretary._id,
      createdAt: new Date(Date.now() - 86400000),
      updatedAt: new Date(Date.now() - 86400000),
    });

    const late = await makeMember(s, { building: 'A1', flatIndex: 0 });
    const res = await api().get('/api/v1/announcements').set(auth(late.token));
    expect(res.status).toBe(200);
    expect(res.body.data.map((x) => x.title).sort()).toEqual(['Earlier Notice', 'Legacy Notice']);
  });

  it('newly registered resident in a new building sees notices posted to all then-existing buildings', async () => {
    const s = await makeSociety();
    const { Announcement, Building } = require('../../src/models');
    const allExisting = [s.buildings.A1._id, s.buildings.A2._id];
    const past = new Date(Date.now() - 86400000);
    await Building.collection.updateMany(
      { societyId: s.society._id },
      { $set: { createdAt: new Date(past.getTime() - 60000) } },
    );

    // 1) New announcement posted with all currently existing buildings selected -> normalized to []
    const created = await post(s, {
      title: 'All Checked Notice',
      body: 'Secretary ticked every building',
      buildingIds: allExisting.map(String),
    });
    expect(created.status).toBe(201);
    expect(created.body.data.buildingIds).toEqual([]);

    // 2) Legacy announcement stored with explicit [A1, A2] before building D existed
    await Announcement.collection.insertOne({
      societyId: s.society._id,
      title: 'Legacy All-Buildings Notice',
      body: 'Stored with explicit A1 and A2',
      kind: 'EVENT',
      buildingIds: allExisting,
      createdBy: s.secretary._id,
      createdAt: past,
      updatedAt: past,
    });

    // 3) Genuine single-building notice (only A1 out of A1+A2)
    await Announcement.collection.insertOne({
      societyId: s.society._id,
      title: 'Only A1 Notice',
      body: 'Strictly for A1',
      kind: 'NOTICE',
      buildingIds: [s.buildings.A1._id],
      createdBy: s.secretary._id,
      createdAt: past,
      updatedAt: past,
    });

    // Register a brand-new resident in a brand-new building D
    const { residentPayload, PASSWORD } = require('../helpers/factories');
    const reg = await api()
      .post('/api/v1/auth/register')
      .send(residentPayload(s, { buildingName: 'D', flatNumber: '201' }));
    expect(reg.status).toBe(201);
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ login: reg.body.data.email, password: PASSWORD });
    const dToken = login.body.data.accessToken;

    const list = await api().get('/api/v1/announcements').set(auth(dToken));
    expect(list.status).toBe(200);
    expect(list.body.data.map((x) => x.title).sort()).toEqual([
      'All Checked Notice',
      'Legacy All-Buildings Notice',
    ]);
    expect(list.body.meta.total).toBe(2);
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

  it('all members and the secretary see all complaints in their society; secretary can filter', async () => {
    const s = await makeSociety();
    const a = await makeMember(s, { flatIndex: 0 });
    const b = await makeMember(s, { flatIndex: 1 });
    await raise(a, { title: 'Complaint from A' });
    const second = await raise(b, { title: 'Complaint from B' });
    const seenByA = await api().get('/api/v1/complaints').set(auth(a.token));
    expect(seenByA.body.data.map((c) => c.title).sort()).toEqual([
      'Complaint from A',
      'Complaint from B',
    ]);
    expect(seenByA.body.data[0].userName).toBeTruthy();
    expect(seenByA.body.data[0].userRole).toBe('MEMBER');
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

  it('allows comments from any member and the secretary in the same society, not on closed tickets', async () => {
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
      userRole: 'MEMBER',
    });
    const bySecretary = await comment(s.token, 'Plumber is coming');
    expect(bySecretary.body.data.comments).toHaveLength(2);
    expect(bySecretary.body.data.comments[1]).toMatchObject({
      text: 'Plumber is coming',
      userName: s.secretary.name,
      userRole: 'SECRETARY',
    });
    const byNeighbour = await comment(b.token, 'We see it too');
    expect(byNeighbour.status).toBe(200);
    expect(byNeighbour.body.data.comments[2]).toMatchObject({
      text: 'We see it too',
      userName: b.user.name,
      userRole: 'MEMBER',
    });
    expect((await comment(a.token, '')).status).toBe(400);
    expect(
      await Notification.countDocuments({
        societyId: s.society._id,
        userId: a.user._id,
        title: 'New comment on a complaint',
      }),
    ).toBe(2);

    await api()
      .patch(`/api/v1/complaints/${id}/status`)
      .set(auth(s.token))
      .send({ status: 'CLOSED' });
    expect((await comment(a.token)).status).toBe(409);
  });
});
