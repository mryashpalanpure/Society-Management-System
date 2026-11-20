const request = require('supertest');
const { createApp } = require('../../src/app');
const { Society, User, Building, Flat } = require('../../src/models');
const { hashPassword } = require('../../src/utils/password');

const app = createApp();
const PASSWORD = 'Passw0rd!x';
let seq = 0;
const nextId = () => {
  seq += 1;
  return seq;
};
const mobileOf = (n, prefix = 9) => `${prefix}${String(n).padStart(9, '0')}`;

// Smallest valid files for upload tests (real magic numbers).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF');

const api = () => request(app);

async function login(identifier, password = PASSWORD) {
  const res = await api().post('/api/v1/auth/login').send({ login: identifier, password });
  if (res.status !== 200)
    throw new Error(`login failed for ${identifier}: ${JSON.stringify(res.body)}`);
  return res.body.data;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

/** A tenant with approved status, one secretary, buildings A1/A2 with flats 101/102 each. */
async function makeSociety({ status = 'APPROVED', name } = {}) {
  const n = nextId();
  const society = await Society.create({
    name: name || `Society ${n}`,
    address: '12 Main Road',
    city: 'Pune',
    secretary: { name: `Secretary ${n}`, email: `sec${n}@example.com`, mobile: mobileOf(n) },
    status,
  });
  const secretary = await User.create({
    role: 'SECRETARY',
    status: 'ACTIVE',
    societyId: society._id,
    name: `Secretary ${n}`,
    email: `sec${n}@example.com`,
    username: `secretary${n}`,
    mobile: mobileOf(n),
    passwordHash: await hashPassword(PASSWORD),
  });
  const buildings = {};
  const flats = {};
  for (const name of ['A1', 'A2']) {
    buildings[name] = await Building.create({ societyId: society._id, name, floors: 2 });

    flats[name] = await Flat.create(
      ['101', '102'].map((number) => ({
        societyId: society._id,
        buildingId: buildings[name]._id,
        number,
        floor: 1,
      })),
    );
  }
  const session = status === 'APPROVED' ? await login(secretary.email) : null;
  return { society, secretary, buildings, flats, token: session?.accessToken, session };
}

async function makeMember(s, { building = 'A1', flatIndex = 0, status = 'ACTIVE' } = {}) {
  const n = nextId();
  const flat = s.flats[building][flatIndex];
  const user = await User.create({
    role: 'MEMBER',
    status,
    societyId: s.society._id,
    name: `Resident ${n}`,
    email: `res${n}@example.com`,
    mobile: mobileOf(n, 8),
    buildingId: s.buildings[building]._id,
    flatId: flat._id,
    family: { headName: `Resident ${n}`, members: [{ name: 'Child', age: 8, relation: 'Son' }] },
    emergencyContact: { name: 'Uncle', relation: 'Uncle', mobile: mobileOf(n, 7) },
    passwordHash: await hashPassword(PASSWORD),
  });
  const session = status === 'ACTIVE' ? await login(user.email) : null;
  return { user, flat, token: session?.accessToken, session };
}

async function makeAdmin() {
  const n = nextId();
  const user = await User.create({
    role: 'PLATFORM_ADMIN',
    status: 'ACTIVE',
    name: 'Admin',
    email: `admin${n}@example.com`,
    passwordHash: await hashPassword(PASSWORD),
  });
  const session = await login(user.email);
  return { user, token: session.accessToken };
}

function residentPayload(s, overrides = {}) {
  const n = nextId();
  return {
    societyId: String(s.society._id),
    buildingId: String(s.buildings.A1._id),
    flatId: String(s.flats.A1[0]._id),
    name: 'New Resident',
    email: `new${n}@example.com`,
    password: PASSWORD,
    mobile: mobileOf(n, 9),
    family: { headName: 'New Resident', members: [{ name: 'Kid', age: 5, relation: 'Daughter' }] },
    emergencyContact: { name: 'Brother', relation: 'Brother', mobile: mobileOf(n, 6) },
    ...overrides,
  };
}

const futureDate = (days = 10) => new Date(Date.now() + days * 86400000).toISOString();

/** Creates a collection through the API as the secretary. */
async function makeCollection(s, overrides = {}) {
  const res = await api()
    .post('/api/v1/collections')
    .set(auth(s.token))
    .send({
      title: 'November Maintenance',
      type: 'MAINTENANCE',
      amount: 1500,
      dueDate: futureDate(),
      ...overrides,
    });
  if (res.status !== 201) throw new Error(JSON.stringify(res.body));
  return res.body.data;
}

module.exports = {
  api,
  auth,
  login,
  makeSociety,
  makeMember,
  makeAdmin,
  residentPayload,
  makeCollection,
  futureDate,
  PASSWORD,
  PNG,
  PDF,
  mobileOf,
  nextId,
};
