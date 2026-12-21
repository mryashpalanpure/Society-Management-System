const fs = require('fs');
const os = require('os');
const path = require('path');

describe('jobs', () => {
  // doMock registrations survive isolateModules, so undo them to keep other tests on the real modules.
  afterEach(() => {
    ['node-cron', '../../src/config/env', '../../src/services/reminder.service'].forEach((m) =>
      jest.dontMock(m),
    );
  });

  it('startJobs schedules the sweep when enabled and does nothing when disabled', () => {
    jest.isolateModules(() => {
      const schedule = jest.fn().mockReturnValue({ stop: jest.fn() });
      jest.doMock('node-cron', () => ({ validate: () => true, schedule }));
      jest.doMock('../../src/config/env', () => ({
        CRON_ENABLED: true,
        CRON_SCHEDULE: '0 9 * * *',
      }));
      const { startJobs } = require('../../src/jobs');
      expect(startJobs()).toBeTruthy();
      expect(schedule).toHaveBeenCalledWith('0 9 * * *', expect.any(Function));
    });
    jest.isolateModules(() => {
      jest.doMock('node-cron', () => ({ validate: () => true, schedule: jest.fn() }));
      jest.doMock('../../src/config/env', () => ({
        CRON_ENABLED: false,
        CRON_SCHEDULE: '0 9 * * *',
      }));
      expect(require('../../src/jobs').startJobs()).toBeNull();
    });
    jest.isolateModules(() => {
      jest.doMock('node-cron', () => ({ validate: () => false, schedule: jest.fn() }));
      jest.doMock('../../src/config/env', () => ({
        CRON_ENABLED: true,
        CRON_SCHEDULE: 'nonsense',
      }));
      expect(() => require('../../src/jobs').startJobs()).toThrow(/Invalid CRON_SCHEDULE/);
    });
  });

  it('the scheduled callback runs the sweep and survives failures', async () => {
    let callback;
    const sweep = jest
      .fn()
      .mockResolvedValueOnce({ ok: true })
      .mockRejectedValueOnce(new Error('x'));
    jest.isolateModules(() => {
      jest.doMock('node-cron', () => ({
        validate: () => true,
        schedule: (_c, cb) => {
          callback = cb;
          return {};
        },
      }));
      jest.doMock('../../src/config/env', () => ({
        CRON_ENABLED: true,
        CRON_SCHEDULE: '* * * * *',
      }));
      jest.doMock('../../src/services/reminder.service', () => ({ runDailySweep: sweep }));
      require('../../src/jobs').startJobs();
    });
    await callback();
    await callback();
    expect(sweep).toHaveBeenCalledTimes(2);
  });
});

describe('storage', () => {
  const LocalStorage = require('../../src/storage/local.storage');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sh-store-'));
  const store = new LocalStorage(dir);

  it('saves under <society>/<folder>/<uuid>.ext, reads back and removes', async () => {
    const key = await store.save({
      buffer: Buffer.from('hello'),
      societyId: 'soc1',
      folder: 'bills',
      ext: '.pdf',
    });
    expect(key).toMatch(/^soc1\/bills\/[0-9a-f-]{36}\.pdf$/);
    const { stream } = await store.getDownload(key);
    const chunks = [];
    for await (const c of stream) chunks.push(c);
    expect(Buffer.concat(chunks).toString()).toBe('hello');
    await store.remove(key);
    await expect(store.getDownload(key)).rejects.toMatchObject({ statusCode: 404 });
    await store.remove(key); // removing twice is fine
  });

  it('blocks path traversal', () => {
    expect(() => store.resolve('../../etc/passwd')).toThrow(/Invalid file key/);
    expect(() => store.resolve('soc1/../../x')).toThrow();
    expect(store.resolve('soc1/a.png').startsWith(dir)).toBe(true);
  });

  it('facade: storeUpload picks the extension from the mimetype; driver can be swapped', async () => {
    const storage = require('../../src/storage');
    const fake = {
      save: jest.fn().mockResolvedValue('k'),
      getDownload: jest.fn(),
      remove: jest.fn(),
    };
    storage.setStorage(fake);
    expect(storage.getStorage()).toBe(fake);
    await storage.storeUpload(
      { buffer: Buffer.from('x'), mimetype: 'image/webp' },
      { societyId: 5, folder: 'qr' },
    );
    expect(fake.save).toHaveBeenCalledWith(
      expect.objectContaining({ societyId: '5', folder: 'qr', ext: '.webp' }),
    );
    storage.setStorage(undefined);
    expect(storage.getStorage()).toBeInstanceOf(LocalStorage);
  });
});

describe('mailer / sms / push utilities', () => {
  it('sendMail works with the json transport and never throws', async () => {
    const { sendMail } = jest.requireActual('../../src/utils/mailer');
    expect(await sendMail({ to: 'a@b.com', subject: 's', text: 't' })).toBe(true);
    expect(await sendMail({ subject: 's' })).toBe(false);
    expect(await sendMail({ to: 'not an address\n\n', subject: 's', text: 't' })).toBeDefined();
  });

  it('sendSms resolves', async () => {
    expect(await jest.requireActual('../../src/utils/sms').sendSms('9876543210', 'hi')).toBe(true);
  });

  it('push is disabled without VAPID keys', async () => {
    const push = jest.requireActual('../../src/utils/push');
    expect(push.isPushEnabled()).toBe(false);
    expect(await push.sendPush({ endpoint: 'e', keys: {} }, {})).toBe('disabled');
  });

  it('push maps web-push outcomes (sent / gone / failed)', async () => {
    const send = jest.fn();
    let push;
    jest.isolateModules(() => {
      process.env.VAPID_PUBLIC_KEY = 'pub';
      process.env.VAPID_PRIVATE_KEY = 'priv';
      jest.doMock('web-push', () => ({ setVapidDetails: jest.fn(), sendNotification: send }));
      push = jest.requireActual('../../src/utils/push');
    });
    process.env.VAPID_PUBLIC_KEY = '';
    process.env.VAPID_PRIVATE_KEY = '';
    expect(push.isPushEnabled()).toBe(true);
    const sub = { endpoint: 'https://p.example/1', keys: { p256dh: 'a', auth: 'b' } };
    send.mockResolvedValueOnce({});
    expect(await push.sendPush(sub, { t: 1 })).toBe('sent');
    send.mockRejectedValueOnce({ statusCode: 410 });
    expect(await push.sendPush(sub, {})).toBe('gone');
    send.mockRejectedValueOnce({ statusCode: 404 });
    expect(await push.sendPush(sub, {})).toBe('gone');
    send.mockRejectedValueOnce(new Error('network'));
    expect(await push.sendPush(sub, {})).toBe('failed');
  });
});

describe('environment validation', () => {
  it('fails fast with a helpful message when secrets are missing or too short', () => {
    const saved = { ...process.env };
    jest.isolateModules(() => {
      process.env.JWT_ACCESS_SECRET = 'short';
      expect(() => require('../../src/config/env')).toThrow(/JWT_ACCESS_SECRET/);
    });
    Object.assign(process.env, saved);
  });

  it('derives helpers (cors origins, upload size)', () => {
    const env = require('../../src/config/env');
    expect(env.isTest).toBe(true);
    expect(env.corsOrigins).toEqual(['http://localhost:5173']);
    expect(env.maxUploadBytes).toBe(5 * 1024 * 1024);
    expect(Object.isFrozen(env)).toBe(true);
  });
});

describe('building helpers', () => {
  it('findOrCreateBuilding and findOrCreateFlat reuse case-insensitive matches and derive floor', async () => {
    const { makeSociety } = require('../helpers/factories');
    const {
      findOrCreateBuilding,
      findOrCreateFlat,
    } = require('../../src/services/building.service');
    const s = await makeSociety();
    const b1 = await findOrCreateBuilding(s.society._id, 'Wing B');
    const b2 = await findOrCreateBuilding(s.society._id, 'wing b');
    expect(String(b1._id)).toBe(String(b2._id));
    const f1 = await findOrCreateFlat(s.society._id, b1._id, '304');
    const f2 = await findOrCreateFlat(s.society._id, b1._id, '304');
    expect(String(f1._id)).toBe(String(f2._id));
    expect(f1.floor).toBe(3);
    const ground = await findOrCreateFlat(s.society._id, b1._id, 'G1');
    expect(ground.floor).toBe(0);
  });
});
