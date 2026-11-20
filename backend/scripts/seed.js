/* Seeds a demo society "Prayosha Prime A" (buildings A1-A5) with realistic sample data.
 *   npm run seed            -> adds the demo data (skips if it already exists)
 *   npm run seed -- --reset -> wipes the whole database first
 */
const mongoose = require('mongoose');
const env = require('../src/config/env');
const { connectDb, disconnectDb } = require('../src/config/db');
const m = require('../src/models');
const { hashPassword } = require('../src/utils/password');

const DAY = 86400000;
const daysFromNow = (d) => new Date(Date.now() + d * DAY);
const CREDENTIALS = {
  admin: {
    login: process.env.SEED_ADMIN_EMAIL || 'admin@societyhub.local',
    password: process.env.SEED_ADMIN_PASSWORD || 'Admin@12345',
  },
  secretary: { login: 'secretary', password: 'Secretary@123' },
  resident: { login: 'aarav.sharma@example.com', password: 'Resident@123' },
};

const RESIDENTS = [
  ['Aarav Sharma', 'Meera Sharma', 'Wife'],
  ['Diya Patel', 'Kiran Patel', 'Husband'],
  ['Rohan Iyer', 'Lakshmi Iyer', 'Mother'],
  ['Sneha Kulkarni', 'Amit Kulkarni', 'Husband'],
  ['Vikram Singh', 'Pooja Singh', 'Wife'],
  ['Ananya Reddy', 'Suresh Reddy', 'Father'],
  ['Karan Mehta', 'Neha Mehta', 'Wife'],
  ['Ishita Nair', 'Gopal Nair', 'Father'],
  ['Rahul Verma', 'Sunita Verma', 'Mother'],
  ['Priya Joshi', 'Mahesh Joshi', 'Husband'],
  ['Arjun Desai', 'Rekha Desai', 'Mother'],
  ['Kavya Rao', 'Prakash Rao', 'Father'],
  ['Manish Gupta', 'Anita Gupta', 'Wife'],
  ['Tanvi Shah', 'Hitesh Shah', 'Father'],
  ['Siddharth Jain', 'Mamta Jain', 'Mother'],
  ['Nisha Pillai', 'Ravi Pillai', 'Husband'],
  ['Harsh Bhatt', 'Jaya Bhatt', 'Mother'],
];

async function seed() {
  const passwordHash = await hashPassword(CREDENTIALS.resident.password);

  await m.User.create({
    role: 'PLATFORM_ADMIN',
    status: 'ACTIVE',
    name: 'Platform Admin',
    email: CREDENTIALS.admin.login,
    passwordHash: await hashPassword(CREDENTIALS.admin.password),
  });

  const society = await m.Society.create({
    name: 'Prayosha Prime A',
    address: 'Survey No. 21, Baner Road',
    city: 'Pune',
    state: 'Maharashtra',
    pincode: '411045',
    secretary: {
      name: 'Mrs. Meenal Deshpande',
      email: 'secretary@prayosha.example',
      mobile: '9822012345',
    },
    status: 'APPROVED',
    reviewedAt: new Date(),
    bankDetails: {
      accountName: 'Prayosha Prime A CHS',
      accountNumber: '123456789012',
      ifsc: 'SBIN0001234',
      bankName: 'State Bank of India',
      upiId: 'prayoshaprime@sbi',
    },
  });
  const societyId = society._id;

  const secretary = await m.User.create({
    role: 'SECRETARY',
    status: 'ACTIVE',
    societyId,
    name: 'Meenal Deshpande',
    email: 'secretary@prayosha.example',
    username: CREDENTIALS.secretary.login,
    mobile: '9822012345',
    passwordHash: await hashPassword(CREDENTIALS.secretary.password),
  });

  // Buildings A1..A5 with 3 floors x 4 flats = 12 flats each
  const buildings = await m.Building.insertMany(
    ['A1', 'A2', 'A3', 'A4', 'A5'].map((name) => ({ societyId, name, floors: 3 })),
  );
  const flatDocs = buildings.flatMap((b) =>
    [1, 2, 3].flatMap((floor) =>
      [1, 2, 3, 4].map((n) => ({ societyId, buildingId: b._id, number: `${floor}0${n}`, floor })),
    ),
  );
  const flats = await m.Flat.insertMany(flatDocs);
  const flatsOf = (b) => flats.filter((f) => String(f.buildingId) === String(b._id));

  // 15 ACTIVE residents (3 per building) + 2 PENDING registrations
  const residents = [];
  for (let i = 0; i < RESIDENTS.length; i += 1) {
    const [name, emName, emRel] = RESIDENTS[i];
    const pending = i >= 15;
    const b = buildings[pending ? i - 15 : Math.floor(i / 3)];
    const flat = flatsOf(b)[pending ? 5 : i % 3];

    residents.push(
      await m.User.create({
        role: 'MEMBER',
        status: pending ? 'PENDING' : 'ACTIVE',
        societyId,
        name,
        email: `${name.toLowerCase().replace(' ', '.')}@example.com`,
        mobile: `98${String(10000000 + i * 1111).slice(0, 8)}`,
        mobileVerified: i % 2 === 0,
        buildingId: b._id,
        flatId: flat._id,
        passwordHash,
        family: {
          headName: name,
          members: [
            {
              name: emName,
              age: 30 + (i % 15),
              relation: emRel === 'Wife' || emRel === 'Husband' ? 'Spouse' : 'Parent',
            },
            { name: `${name.split(' ')[0]} Jr`, age: 4 + (i % 10), relation: 'Child' },
          ],
        },
        emergencyContact: {
          name: emName,
          relation: emRel,
          mobile: `97${String(20000000 + i * 1357).slice(0, 8)}`,
        },
        approvedBy: pending ? undefined : secretary._id,
        approvedAt: pending ? undefined : new Date(),
      }),
    );
  }
  const active = residents.filter((r) => r.status === 'ACTIVE');

  // Collections: this month's maintenance (upcoming) + a festival chanda that is already overdue
  const maintenance = await m.Collection.create({
    societyId,
    title: 'Monthly Maintenance',
    type: 'MAINTENANCE',
    description: 'Water, security, lift and common-area upkeep.',
    amount: 1500,
    dueDate: daysFromNow(7),
    createdBy: secretary._id,
  });
  const chanda = await m.Collection.create({
    societyId,
    title: 'Ganesh Utsav Chanda',
    type: 'FESTIVAL',
    description: 'Decoration, prasad and cultural programme.',
    amount: 501,
    dueDate: daysFromNow(-6),
    createdBy: secretary._id,
  });
  const rows = [];
  flats.forEach((f) => {
    rows.push({
      societyId,
      collectionId: maintenance._id,
      buildingId: f.buildingId,
      flatId: f._id,
      amount: 1500,
      dueDate: maintenance.dueDate,
    });
    rows.push({
      societyId,
      collectionId: chanda._id,
      buildingId: f.buildingId,
      flatId: f._id,
      amount: 501,
      dueDate: chanda.dueDate,
      status: 'OVERDUE',
    });
  });
  const payments = await m.Payment.insertMany(rows);

  const payOf = (resident, collection) =>
    payments.find(
      (p) =>
        String(p.flatId) === String(resident.flatId) &&
        String(p.collectionId) === String(collection._id),
    );
  const settle = (resident, collection, patch) =>
    m.Payment.updateOne(
      { _id: payOf(resident, collection)._id, societyId },
      { userId: resident._id, method: 'UPI', ...patch },
    );
  const proof = (i) => ({ utr: `SEEDUTR${String(100000 + i)}`, submittedAt: daysFromNow(-3) });
  for (let i = 0; i < active.length; i += 1) {
    if (i < 6)
      await settle(active[i], chanda, {
        ...proof(i),
        status: 'PAID',
        verifiedBy: secretary._id,
        verifiedAt: daysFromNow(-2),
        receiptNo: `RCT-SEED-${1000 + i}`,
      });
    else if (i < 9) await settle(active[i], chanda, { ...proof(i), status: 'SUBMITTED' });
    else if (i === 9)
      await settle(active[i], chanda, {
        ...proof(i),
        status: 'REJECTED',
        rejectionReason: 'Amount does not match the screenshot',
        verifiedBy: secretary._id,
        verifiedAt: daysFromNow(-1),
      });

    if (i < 4)
      await settle(active[i], maintenance, {
        ...proof(i + 50),
        status: 'PAID',
        verifiedBy: secretary._id,
        verifiedAt: new Date(),
        receiptNo: `RCT-SEED-${2000 + i}`,
      });
  }

  await m.Expense.insertMany(
    [
      {
        title: 'Security guards salary',
        category: 'SALARY',
        amount: 18000,
        spentOn: daysFromNow(-4),
        createdBy: secretary._id,
      },
      {
        title: 'Lift AMC quarterly',
        category: 'REPAIRS',
        amount: 6500,
        spentOn: daysFromNow(-3),
        createdBy: secretary._id,
      },
      {
        title: 'Common area electricity',
        category: 'ELECTRICITY',
        amount: 4200,
        spentOn: daysFromNow(-2),
        createdBy: secretary._id,
      },
      {
        title: 'Housekeeping supplies',
        category: 'CLEANING',
        amount: 1850,
        spentOn: daysFromNow(-1),
        createdBy: secretary._id,
      },
      {
        title: 'Ganesh pandal decoration',
        category: 'FESTIVAL',
        amount: 5200,
        spentOn: daysFromNow(-5),
        createdBy: secretary._id,
      },
    ].map((e) => ({ ...e, societyId })),
  );

  await m.Announcement.insertMany([
    {
      societyId,
      title: 'Water tank cleaning on Sunday',
      body: 'The overhead tanks will be cleaned on Sunday 8am-1pm. Please store water in advance.',
      kind: 'NOTICE',
      createdBy: secretary._id,
    },
    {
      societyId,
      title: 'A1 lift maintenance',
      body: 'The lift in building A1 will be out of service on Wednesday between 10am and 2pm.',
      kind: 'NOTICE',
      buildingIds: [buildings[0]._id],
      createdBy: secretary._id,
    },
    {
      societyId,
      title: 'Diwali get-together',
      body: 'Join us in the clubhouse lawn for sweets and rangoli.',
      kind: 'EVENT',
      eventDate: daysFromNow(14),
      createdBy: secretary._id,
    },
  ]);

  await m.EmergencyService.insertMany(
    [
      { title: 'Main gate security', category: 'SECURITY', phone: '9822099001' },
      { title: 'Ambulance', category: 'MEDICAL', phone: '108' },
      { title: 'Fire brigade', category: 'FIRE', phone: '101' },
      { title: 'Police', category: 'POLICE', phone: '100' },
      { title: 'Plumber (Ramesh)', category: 'PLUMBER', phone: '9822099002' },
      {
        title: 'A1 lift technician',
        category: 'LIFT',
        phone: '9822099003',
        buildingId: buildings[0]._id,
      },
    ].map((e) => ({ ...e, societyId, createdBy: secretary._id })),
  );

  const poll = await m.Poll.create({
    societyId,
    question: 'Which colour should we paint the lobby?',
    options: [{ text: 'Warm white' }, { text: 'Soft grey' }, { text: 'Light beige' }],
    closesAt: daysFromNow(5),
    createdBy: secretary._id,
  });
  await m.PollVote.insertMany(
    active.slice(0, 5).map((r, i) => ({
      societyId,
      pollId: poll._id,
      userId: r._id,
      optionId: poll.options[i % 3]._id,
    })),
  );

  await m.Complaint.create({
    societyId,
    userId: active[0]._id,
    buildingId: active[0].buildingId,
    title: 'Water leakage in parking',
    description: 'There is a pipe leak near the A1 parking entrance.',
    category: 'WATER',
    status: 'IN_PROGRESS',
    comments: [
      {
        userId: secretary._id,
        userName: secretary.name,
        text: 'Plumber has been informed.',
        at: new Date(),
      },
    ],
  });
  await m.Notification.insertMany(
    active.map((r) => ({
      societyId,
      userId: r._id,
      type: 'COLLECTION',
      title: 'New collection: Monthly Maintenance',
      body: 'Rs. 1500 due soon',
      refId: maintenance._id,
    })),
  );
  await m.AuditLog.create({
    societyId,
    actorId: secretary._id,
    actorName: secretary.name,
    action: 'COLLECTION_CREATED',
    entity: 'Collection',
    entityId: maintenance._id,
  });

  return { societyId, flats: flats.length, residents: residents.length };
}

async function main() {
  if (env.isProd && !process.argv.includes('--force'))
    throw new Error('Refusing to seed in production without --force');
  await connectDb();
  if (process.argv.includes('--reset')) {
    await mongoose.connection.dropDatabase();
    await Promise.all(Object.values(m).map((model) => model.syncIndexes()));
    console.log('Database reset.');
  }
  if (await m.Society.exists({ name: 'Prayosha Prime A' })) {
    console.log('Demo society already exists. Use "npm run seed -- --reset" to recreate it.');
  } else {
    const result = await seed();
    console.log(`Seeded Prayosha Prime A: ${result.flats} flats, ${result.residents} residents.`);
  }
  console.log('\nLogin credentials');
  Object.entries(CREDENTIALS).forEach(([role, c]) =>
    console.log(`  ${role.padEnd(10)} ${c.login}  /  ${c.password}`),
  );
  await disconnectDb();
}

main().catch(async (err) => {
  console.error(err);
  await disconnectDb();
  process.exit(1);
});
