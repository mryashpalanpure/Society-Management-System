const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

// External side effects are mocked for every test: no real mail, SMS or push is ever sent.
jest.mock('../../src/utils/mailer', () => ({ sendMail: jest.fn().mockResolvedValue(true) }));
jest.mock('../../src/utils/sms', () => ({ sendSms: jest.fn().mockResolvedValue(true) }));
jest.mock('../../src/utils/push', () => ({
  sendPush: jest.fn().mockResolvedValue('sent'),
  isPushEnabled: jest.fn().mockReturnValue(true),
}));

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init())); // build indexes
});

afterEach(async () => {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
  jest.clearAllMocks();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
