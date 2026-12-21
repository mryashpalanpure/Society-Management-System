const authV = require('../../src/validators/auth.validator');
const societyV = require('../../src/validators/society.validator');
const financeV = require('../../src/validators/finance.validator');
const engageV = require('../../src/validators/engagement.validator');
const memberV = require('../../src/validators/member.validator');
const { mobile } = require('../../src/validators/common');

const id = '64b000000000000000000001';
const validResident = {
  societyId: id,
  buildingName: 'A1',
  flatNumber: '101',
  name: 'Asha Rao',
  email: 'Asha@Example.com',
  username: 'asha_rao',
  password: 'Passw0rd!x',
  mobile: '9876543210',
  family: { headName: 'Asha Rao', members: [] },
  emergencyContact: { name: 'Ravi', relation: 'Brother', mobile: '9123456780' },
};

describe('mobile number validation', () => {
  it.each(['9876543210', '6000000000', '7123456789', '8123456789'])('accepts %s', (v) => {
    expect(mobile.safeParse(v).success).toBe(true);
  });
  it.each([
    '5876543210',
    '987654321',
    '98765432101',
    'abcdefghij',
    '',
    '+919876543210',
    '98765 43210',
  ])('rejects %p', (v) => {
    expect(mobile.safeParse(v).success).toBe(false);
  });
});

describe('registerResident', () => {
  it('accepts a valid payload and normalises email', () => {
    const r = authV.registerResident.safeParse(validResident);
    expect(r.success).toBe(true);
    expect(r.data.email).toBe('asha@example.com');
  });
  it('requires the emergency contact', () => {
    const { emergencyContact, ...rest } = validResident;
    expect(authV.registerResident.safeParse(rest).success).toBe(false);
  });
  it('requires a valid emergency mobile', () => {
    const bad = {
      ...validResident,
      emergencyContact: { ...validResident.emergencyContact, mobile: '12345' },
    };
    expect(authV.registerResident.safeParse(bad).success).toBe(false);
  });
  it('rejects emergency contact equal to own mobile', () => {
    const bad = {
      ...validResident,
      emergencyContact: { ...validResident.emergencyContact, mobile: validResident.mobile },
    };
    const r = authV.registerResident.safeParse(bad);
    expect(r.success).toBe(false);
    expect(r.error.issues[0].path).toEqual(['emergencyContact', 'mobile']);
  });
  it('limits family size (boundary 15 ok, 16 rejected)', () => {
    const member = { name: 'Kid', age: 3, relation: 'Son' };
    const make = (n) => ({
      ...validResident,
      family: { headName: 'Asha Rao', members: Array(n).fill(member) },
    });
    expect(authV.registerResident.safeParse(make(15)).success).toBe(true);
    expect(authV.registerResident.safeParse(make(16)).success).toBe(false);
  });
  it('validates member age boundaries (0..120)', () => {
    const make = (age) => ({
      ...validResident,
      family: { headName: 'Asha', members: [{ name: 'Kid', age, relation: 'Son' }] },
    });
    expect(authV.registerResident.safeParse(make(0)).success).toBe(true);
    expect(authV.registerResident.safeParse(make(120)).success).toBe(true);
    expect(authV.registerResident.safeParse(make(121)).success).toBe(false);
    expect(authV.registerResident.safeParse(make(-1)).success).toBe(false);
  });
  it('rejects weak password and empty building/flat', () => {
    expect(authV.registerResident.safeParse({ ...validResident, password: 'weak' }).success).toBe(
      false,
    );
    expect(authV.registerResident.safeParse({ ...validResident, flatNumber: '' }).success).toBe(
      false,
    );
    expect(authV.registerResident.safeParse({ ...validResident, buildingName: '' }).success).toBe(
      false,
    );
  });
});

describe('registerSociety + login', () => {
  const body = {
    society: { name: 'Prayosha Prime A', address: '1 Park Road', city: 'Pune', pincode: '411001' },
    secretary: {
      name: 'Meera',
      email: 'm@x.com',
      mobile: '9876543210',
      username: 'Meera_01',
      password: 'Passw0rd!x',
    },
  };
  it('accepts and lowercases the username', () => {
    const r = authV.registerSociety.safeParse(body);
    expect(r.success).toBe(true);
    expect(r.data.secretary.username).toBe('meera_01');
  });
  it('rejects bad pincode and username', () => {
    expect(
      authV.registerSociety.safeParse({ ...body, society: { ...body.society, pincode: '123' } })
        .success,
    ).toBe(false);
    expect(
      authV.registerSociety.safeParse({
        ...body,
        secretary: { ...body.secretary, username: 'a b' },
      }).success,
    ).toBe(false);
  });
  it('login and refresh schemas', () => {
    expect(authV.login.safeParse({ login: 'ab', password: 'x' }).success).toBe(false);
    expect(authV.refresh.safeParse({ refreshToken: 'short' }).success).toBe(false);
  });
});

describe('society validators', () => {
  it('bank details: IFSC and account number', () => {
    const base = {
      accountName: 'Prayosha CHS',
      accountNumber: '123456789012',
      ifsc: 'sbin0001234',
      bankName: 'SBI',
      upiId: 'prayosha@sbi',
    };
    const ok = societyV.bankDetails.safeParse(base);
    expect(ok.success).toBe(true);
    expect(ok.data.ifsc).toBe('SBIN0001234');
    expect(societyV.bankDetails.safeParse({ ...base, ifsc: 'BAD' }).success).toBe(false);
    expect(societyV.bankDetails.safeParse({ ...base, accountNumber: '12345678' }).success).toBe(
      false,
    ); // 8 < 9
    expect(societyV.bankDetails.safeParse({ ...base, upiId: 'nope' }).success).toBe(false);
    expect(societyV.bankDetails.safeParse({ ...base, upiId: '' }).success).toBe(true);
    expect(societyV.bankDetails.safeParse({ ...base, upiId: 'society@sbi.in' }).success).toBe(true);
  });
  it('emergency numbers: 10-digit mobile or short code', () => {
    const p = (phone) => societyV.emergencyService.safeParse({ title: 'Ambulance', phone }).success;
    expect(p('108')).toBe(true);
    expect(p('9876543210')).toBe(true);
    expect(p('12')).toBe(false);
    expect(p('1234567890')).toBe(false);
  });
});

describe('finance validators', () => {
  it('collection: coerces and bounds amount', () => {
    const base = {
      title: 'Maintenance',
      type: 'MAINTENANCE',
      dueDate: '2026-12-01',
      amount: '1500',
    };
    const r = financeV.collection.safeParse(base);
    expect(r.success).toBe(true);
    expect(r.data.amount).toBe(1500);
    expect(r.data.dueDate).toBeInstanceOf(Date);
    expect(financeV.collection.safeParse({ ...base, amount: 0 }).success).toBe(false);
    expect(financeV.collection.safeParse({ ...base, amount: -10 }).success).toBe(false);
    expect(financeV.collection.safeParse({ ...base, type: 'LOAN' }).success).toBe(false);
    expect(financeV.collection.safeParse({ ...base, dueDate: 'not a date' }).success).toBe(false);
  });
  it('payment submit: UTR format boundaries', () => {
    const p = (utr) => financeV.paymentSubmit.safeParse({ utr }).success;
    expect(p('A'.repeat(8))).toBe(true);
    expect(p('A'.repeat(30))).toBe(true);
    expect(p('A'.repeat(7))).toBe(false);
    expect(p('A'.repeat(31))).toBe(false);
    expect(p('UTR-1234567')).toBe(false);
    expect(financeV.paymentSubmit.parse({ utr: '123456789012' }).method).toBe('UPI');
  });
  it('report month and expense', () => {
    expect(financeV.reportQuery.safeParse({ month: '2026-11' }).success).toBe(true);
    expect(financeV.reportQuery.safeParse({ month: '2026-1' }).success).toBe(false);
    expect(
      financeV.expense.safeParse({ title: 'Lift repair', amount: 500, spentOn: '2026-11-01' }).data
        .category,
    ).toBe('OTHER');
  });
});

describe('engagement + member validators', () => {
  it('event announcements need a date', () => {
    const base = { title: 'Diwali meet', body: 'Come along', kind: 'EVENT' };
    expect(engageV.announcement.safeParse(base).success).toBe(false);
    expect(engageV.announcement.safeParse({ ...base, eventDate: '2026-11-08' }).success).toBe(true);
    expect(engageV.announcement.safeParse({ title: 'Water cut', body: 'Tomorrow' }).data.kind).toBe(
      'NOTICE',
    );
  });
  it('push subscription shape', () => {
    expect(
      engageV.pushSubscription.safeParse({
        endpoint: 'https://push.example/abc',
        keys: { p256dh: 'x'.repeat(12), auth: 'y'.repeat(6) },
      }).success,
    ).toBe(true);
    expect(engageV.pushSubscription.safeParse({ endpoint: 'nope', keys: {} }).success).toBe(false);
  });
  it('profile update', () => {
    expect(memberV.updateProfile.safeParse({}).success).toBe(false);
    expect(memberV.updateProfile.safeParse({ mobile: '9876543210' }).success).toBe(true);
    expect(memberV.listQuery.parse({}).limit).toBe(20);
  });
});
