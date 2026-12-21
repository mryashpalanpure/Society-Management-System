import { describe, expect, it } from 'vitest';
import {
  familyPayload,
  hasErrors,
  validateEmail,
  validateFamilyForm,
  validateMobile,
  validatePassword,
  validateRequired,
  validateUtr,
} from '../src/lib/validation';
import {
  currentMonth,
  formatDate,
  formatDateTime,
  formatINR,
  labelize,
  statusTone,
} from '../src/lib/format';
import { toFormData, errorMessage } from '../src/lib/api';

const validFamily = () => ({
  mobile: '9876543210',
  headName: 'Asha Rao',
  members: [{ name: 'Kid', age: '5', relation: 'Son' }],
  emergencyName: 'Ravi',
  emergencyRelation: 'Brother',
  emergencyMobile: '9123456780',
});

describe('mobile validation (Indian 10-digit)', () => {
  it.each(['9876543210', '6000000000', '7999999999', '8123456789'])('accepts %s', (v) =>
    expect(validateMobile(v)).toBe(''),
  );
  it.each([
    ['', 'required'],
    ['5876543210', 'valid 10-digit'],
    ['987654321', 'valid 10-digit'],
    ['98765432101', 'valid 10-digit'],
    ['98765abcde', 'valid 10-digit'],
    ['+919876543210', 'valid 10-digit'],
  ])('rejects %p', (v, text) => expect(validateMobile(v)).toContain(text));
  it('uses a custom label', () =>
    expect(validateMobile('', 'Emergency number')).toBe('Emergency number is required'));
});

describe('other field validators', () => {
  it('password policy', () => {
    expect(validatePassword('Passw0rd!x')).toBe('');
    expect(validatePassword('')).toMatch(/required/);
    ['Sh1!', 'nouppercase1!', 'NOLOWERCASE1!', 'NoNumber!!!', 'NoSpecial123'].forEach((p) =>
      expect(validatePassword(p)).toMatch(/8\+ characters/),
    );
  });
  it('email', () => {
    expect(validateEmail('a@b.co')).toBe('');
    expect(validateEmail('')).toMatch(/required/);
    expect(validateEmail('a@b')).toMatch(/valid/);
    expect(validateEmail('a b@c.com')).toMatch(/valid/);
  });
  it('UTR boundaries (8-30 alphanumeric)', () => {
    expect(validateUtr('A'.repeat(8))).toBe('');
    expect(validateUtr('A'.repeat(30))).toBe('');
    expect(validateUtr('A'.repeat(7))).toMatch(/8-30/);
    expect(validateUtr('A'.repeat(31))).toMatch(/8-30/);
    expect(validateUtr('UTR-123456')).toMatch(/8-30/);
    expect(validateUtr('')).toMatch(/required/);
  });
  it('required text', () => {
    expect(validateRequired('  ', 'Name')).toBe('Name is required');
    expect(validateRequired('Al', 'Name')).toBe('');
    expect(validateRequired(undefined, 'Name')).toBe('Name is required');
  });
});

describe('validateFamilyForm', () => {
  it('passes for a complete form', () => {
    const errors = validateFamilyForm(validFamily());
    expect(errors).toEqual({});
    expect(hasErrors(errors)).toBe(false);
  });
  it('mobile is compulsory', () => {
    expect(validateFamilyForm({ ...validFamily(), mobile: '' }).mobile).toMatch(/required/);
    expect(validateFamilyForm({ ...validFamily(), mobile: '12345' }).mobile).toMatch(/valid/);
  });
  it('emergency contact is compulsory (name, relation, number)', () => {
    const errors = validateFamilyForm({
      ...validFamily(),
      emergencyName: '',
      emergencyRelation: '',
      emergencyMobile: '',
    });
    expect(errors.emergency).toEqual({
      name: 'Emergency contact name is required',
      relation: 'Relation is required',
      mobile: 'Emergency number is required',
    });
  });
  it('emergency number must be valid and different from own mobile', () => {
    expect(
      validateFamilyForm({ ...validFamily(), emergencyMobile: '123' }).emergency.mobile,
    ).toMatch(/valid/);
    expect(
      validateFamilyForm({ ...validFamily(), emergencyMobile: '9876543210' }).emergency.mobile,
    ).toMatch(/differ/);
  });
  it('head of family is required', () => {
    expect(validateFamilyForm({ ...validFamily(), headName: ' ' }).headName).toMatch(/required/);
  });
  it('validates each member row (name, age 0-120, relation)', () => {
    const rows = (members) => validateFamilyForm({ ...validFamily(), members }).members;
    expect(rows([{ name: '', age: '', relation: '' }])[0]).toEqual({
      name: 'Name is required',
      age: 'Age 0-120',
      relation: 'Relation is required',
    });
    expect(rows([{ name: 'A', age: '0', relation: 'x' }])).toBeUndefined(); // boundary 0 ok
    expect(rows([{ name: 'A', age: '120', relation: 'x' }])).toBeUndefined(); // boundary 120 ok
    expect(rows([{ name: 'A', age: '121', relation: 'x' }])[0].age).toBeTruthy();
    expect(rows([{ name: 'A', age: '-1', relation: 'x' }])[0].age).toBeTruthy();
    expect(rows([{ name: 'A', age: 'abc', relation: 'x' }])[0].age).toBeTruthy();
    expect(
      rows([
        { name: 'A', age: '3', relation: 'x' },
        { name: '', age: '3', relation: 'x' },
      ])[1].name,
    ).toBeTruthy();
  });
  it('handles missing members array', () => {
    expect(validateFamilyForm({ ...validFamily(), members: undefined })).toEqual({});
  });
  it('familyPayload trims and converts types', () => {
    const payload = familyPayload({
      ...validFamily(),
      headName: '  Asha Rao ',
      members: [{ name: ' Kid ', age: '5', relation: ' Son ' }],
    });
    expect(payload).toEqual({
      mobile: '9876543210',
      family: { headName: 'Asha Rao', members: [{ name: 'Kid', age: 5, relation: 'Son' }] },
      emergencyContact: { name: 'Ravi', relation: 'Brother', mobile: '9123456780' },
    });
  });
});

describe('format helpers', () => {
  it('formats rupees in the Indian grouping', () => {
    expect(formatINR(1500)).toContain('1,500');
    expect(formatINR(1234567)).toContain('12,34,567');
    expect(formatINR(undefined)).toContain('0');
  });
  it('formats dates safely', () => {
    expect(formatDate('2026-03-14T00:00:00Z')).toMatch(/2026/);
    expect(formatDate(null)).toBe('-');
    expect(formatDateTime(null)).toBe('-');
    expect(formatDateTime('2026-03-14T10:00:00Z')).not.toBe('-');
    expect(currentMonth(new Date())).toMatch(/^\d{4}-\d{2}$/);
  });
  it('labels and tones', () => {
    expect(labelize('REPAIR_FUND')).toBe('Repair fund');
    expect(labelize(undefined)).toBe('');
    expect(statusTone('PAID')).toBe('green');
    expect(statusTone('OVERDUE')).toBe('red');
    expect(statusTone('IN_PROGRESS')).toBe('blue');
    expect(statusTone('???')).toBe('gray');
  });
});

describe('api helpers', () => {
  it('toFormData skips empty values and keeps files', () => {
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    const form = toFormData({ a: '1', b: '', c: undefined, d: null, e: file, f: 0 });
    expect([...form.keys()].sort()).toEqual(['a', 'e', 'f']);
    expect(form.get('e')).toBeInstanceOf(File);
  });
  it('errorMessage prefers validation details, then API message, then error text', () => {
    expect(
      errorMessage({
        response: { data: { error: { message: 'm', details: [{ message: 'detail' }] } } },
      }),
    ).toBe('detail');
    expect(errorMessage({ response: { data: { error: { message: 'api msg' } } } })).toBe('api msg');
    expect(errorMessage(new Error('net down'))).toBe('net down');
    expect(errorMessage(undefined)).toBe('Something went wrong');
  });
});
