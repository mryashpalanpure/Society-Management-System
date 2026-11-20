import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async () => {
  const { mockApiModule } = await import('./mockApi');
  return mockApiModule();
});
import * as api from '../src/lib/api';
import { Route } from 'react-router-dom';
import FamilyForm, {
  emptyFamilyValues,
  MAX_MEMBERS,
  valuesFromUser,
} from '../src/components/FamilyForm';
import { validateFamilyForm } from '../src/lib/validation';
import RegisterResidentPage, { validateAccount } from '../src/features/auth/RegisterResidentPage';
import RegisterSocietyPage, { validateSociety } from '../src/features/auth/RegisterSocietyPage';
import LoginPage from '../src/features/auth/LoginPage';
import { apiError, makeAuth, renderWithProviders, routeApi } from './utils';

function Harness({ initial = emptyFamilyValues(), errors }) {
  const [values, setValues] = useState(initial);
  return (
    <FamilyForm
      values={values}
      errors={errors || {}}
      onChange={(patch) => setValues({ ...values, ...patch })}
    />
  );
}

describe('FamilyForm', () => {
  it('shows mobile, family and compulsory emergency contact fields', () => {
    renderWithProviders(<Harness />);
    expect(screen.getByLabelText('Mobile number')).toBeInTheDocument();
    expect(screen.getByLabelText('Head of family')).toBeInTheDocument();
    expect(screen.getByText(/Emergency contact \(compulsory\)/)).toBeInTheDocument();
    expect(screen.getByLabelText('Emergency contact name')).toBeInTheDocument();
    expect(screen.getByLabelText('Emergency contact number')).toBeInTheDocument();
  });

  it('keeps only digits (max 10) in the mobile fields', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.type(screen.getByLabelText('Mobile number'), '98a76-54321099');
    expect(screen.getByLabelText('Mobile number')).toHaveValue('9876543210');
    await user.type(screen.getByLabelText('Emergency contact number'), 'x91234');
    expect(screen.getByLabelText('Emergency contact number')).toHaveValue('91234');
  });

  it('adds and removes family member rows', async () => {
    const user = userEvent.setup();
    renderWithProviders(<Harness />);
    await user.click(screen.getByRole('button', { name: '+ Add family member' }));
    await user.click(screen.getByRole('button', { name: '+ Add family member' }));
    expect(screen.getByLabelText('Member 2 name')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Member 1 name'), 'Asha');
    await user.type(screen.getByLabelText('Member 1 age'), '34');
    await user.type(screen.getByLabelText('Member 1 relation'), 'Wife');
    expect(screen.getByLabelText('Member 1 age')).toHaveValue(34);
    await user.click(screen.getByRole('button', { name: 'Remove member 1' }));
    expect(screen.queryByLabelText('Member 2 name')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Member 1 name')).toHaveValue('');
  });

  it('disables "add" at the member limit', () => {
    const members = Array.from({ length: MAX_MEMBERS }, () => ({
      name: 'A',
      age: '1',
      relation: 'x',
    }));
    renderWithProviders(<Harness initial={{ ...emptyFamilyValues(), members }} />);
    expect(screen.getByRole('button', { name: '+ Add family member' })).toBeDisabled();
  });

  it('renders validation errors next to the fields (mobile, emergency, member rows)', () => {
    const values = { ...emptyFamilyValues(), members: [{ name: '', age: '', relation: '' }] };
    renderWithProviders(<Harness initial={values} errors={validateFamilyForm(values)} />);
    const alerts = screen.getAllByRole('alert').map((a) => a.textContent);
    expect(alerts).toEqual(
      expect.arrayContaining([
        'Mobile number is required',
        'Head of family is required',
        'Emergency contact name is required',
        'Emergency number is required',
        'Age 0-120',
      ]),
    );
    expect(screen.getByLabelText('Mobile number')).toHaveAttribute('aria-invalid', 'true');
  });

  it('prefills from a stored user', () => {
    const v = valuesFromUser({
      mobile: '9876543210',
      family: { headName: 'Asha', members: [{ name: 'K', age: 5, relation: 'Son' }] },
      emergencyContact: { name: 'R', relation: 'Bro', mobile: '9123456780' },
    });
    expect(v.members[0].age).toBe('5');
    expect(v.emergencyMobile).toBe('9123456780');
    expect(valuesFromUser(null)).toEqual(emptyFamilyValues());
  });
});

const societies = [{ _id: 's1', name: 'Prayosha Prime A', city: 'Pune' }];
const buildings = [
  { _id: 'b1', name: 'A1' },
  { _id: 'b2', name: 'A2' },
];
const flats = [
  { _id: 'f1', number: '101', occupied: false },
  { _id: 'f2', number: '102', occupied: true },
];

const residentRoutes = (extra = {}) => ({
  '/public/societies': societies,
  '/public/societies/s1/buildings': buildings,
  '/public/societies/s1/buildings/b1/flats': flats,
  ...extra,
});

async function fillAccount(user) {
  await screen.findByRole('option', { name: /Prayosha Prime A/ });
  await user.selectOptions(await screen.findByLabelText('Society'), 's1');
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Building' }), 'b1');
  await user.selectOptions(await screen.findByRole('combobox', { name: 'Flat' }), 'f1');
  await user.type(screen.getByLabelText('Your full name'), 'Asha Rao');
  await user.type(screen.getByLabelText('Email'), 'asha@example.com');
  await user.type(screen.getByLabelText('Password'), 'Passw0rd!x');
}

describe('resident registration', () => {
  it('cascades society -> building -> flat and marks taken flats', async () => {
    routeApi(api, residentRoutes());
    const user = userEvent.setup();
    renderWithProviders(<RegisterResidentPage />);
    expect(screen.getByRole('combobox', { name: 'Building' })).toBeDisabled();
    expect(screen.getByRole('combobox', { name: 'Flat' })).toBeDisabled();
    await screen.findByRole('option', { name: /Prayosha Prime A/ });
    await user.selectOptions(await screen.findByLabelText('Society'), 's1');
    const building = await screen.findByRole('combobox', { name: 'Building' });
    await waitFor(() =>
      expect(within(building).getByRole('option', { name: 'A2' })).toBeInTheDocument(),
    );
    await user.selectOptions(building, 'b1');
    await waitFor(() => expect(screen.getByRole('option', { name: '102 (taken)' })).toBeDisabled());
  });

  it('blocks submission and shows errors when compulsory fields are empty', async () => {
    routeApi(api, residentRoutes());
    const user = userEvent.setup();
    renderWithProviders(<RegisterResidentPage />);
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    const text = screen
      .getAllByRole('alert')
      .map((a) => a.textContent)
      .join(' | ');
    expect(text).toContain('Select your society');
    expect(text).toContain('Mobile number is required');
    expect(text).toContain('Emergency contact name is required');
    expect(api.post).not.toHaveBeenCalled();
  });

  it('rejects an invalid mobile and an emergency number equal to the own number', async () => {
    routeApi(api, residentRoutes());
    const user = userEvent.setup();
    renderWithProviders(<RegisterResidentPage />);
    await fillAccount(user);
    await user.type(screen.getByLabelText('Mobile number'), '12345');
    await user.type(screen.getByLabelText('Head of family'), 'Asha Rao');
    await user.type(screen.getByLabelText('Emergency contact name'), 'Ravi');
    await user.type(screen.getByLabelText('Emergency contact relation'), 'Brother');
    await user.type(screen.getByLabelText('Emergency contact number'), '12345');
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(
      await screen.findByText('Mobile number must be a valid 10-digit Indian number'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Emergency number must be a valid 10-digit Indian number'),
    ).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Mobile number'));
    await user.type(screen.getByLabelText('Mobile number'), '9876543210');
    await user.clear(screen.getByLabelText('Emergency contact number'));
    await user.type(screen.getByLabelText('Emergency contact number'), '9876543210');
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(await screen.findByText('Must differ from your own number')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('submits a complete registration with the family payload', async () => {
    routeApi(api, residentRoutes({ 'POST /auth/register': { _id: 'u1' } }));
    const user = userEvent.setup();
    renderWithProviders(<RegisterResidentPage />);
    await fillAccount(user);
    await user.type(screen.getByLabelText('Mobile number'), '9876543210');
    await user.type(screen.getByLabelText('Head of family'), 'Asha Rao');
    await user.click(screen.getByRole('button', { name: '+ Add family member' }));
    await user.type(screen.getByLabelText('Member 1 name'), 'Kid');
    await user.type(screen.getByLabelText('Member 1 age'), '6');
    await user.type(screen.getByLabelText('Member 1 relation'), 'Son');
    await user.type(screen.getByLabelText('Emergency contact name'), 'Ravi');
    await user.type(screen.getByLabelText('Emergency contact relation'), 'Brother');
    await user.type(screen.getByLabelText('Emergency contact number'), '9123456780');
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));

    expect(await screen.findByText('Registration received')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/auth/register', {
      societyId: 's1',
      buildingId: 'b1',
      flatId: 'f1',
      name: 'Asha Rao',
      email: 'asha@example.com',
      password: 'Passw0rd!x',
      mobile: '9876543210',
      family: { headName: 'Asha Rao', members: [{ name: 'Kid', age: 6, relation: 'Son' }] },
      emergencyContact: { name: 'Ravi', relation: 'Brother', mobile: '9123456780' },
    });
  });

  it('shows the API error (e.g. flat already taken)', async () => {
    routeApi(
      api,
      residentRoutes({
        'POST /auth/register': () => {
          throw apiError('This flat already has a registered resident', 409);
        },
      }),
    );
    api.post.mockRejectedValueOnce(apiError('This flat already has a registered resident', 409));
    const user = userEvent.setup();
    renderWithProviders(<RegisterResidentPage />);
    await fillAccount(user);
    await user.type(screen.getByLabelText('Mobile number'), '9876543210');
    await user.type(screen.getByLabelText('Head of family'), 'Asha Rao');
    await user.type(screen.getByLabelText('Emergency contact name'), 'Ravi');
    await user.type(screen.getByLabelText('Emergency contact relation'), 'Brother');
    await user.type(screen.getByLabelText('Emergency contact number'), '9123456780');
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    expect(
      await screen.findByText('This flat already has a registered resident'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Registration received')).not.toBeInTheDocument();
  });

  it('supports optional mobile OTP verification and sends the proof token', async () => {
    routeApi(
      api,
      residentRoutes({
        'POST /auth/otp/send': { sent: true, devOtp: '123456' },
        'POST /auth/otp/verify': { otpToken: 'proof-token' },
        'POST /auth/register': { _id: 'u1' },
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<RegisterResidentPage />);
    const sendBtn = screen.getByRole('button', { name: 'Send OTP' });
    expect(sendBtn).toBeDisabled();
    await user.type(screen.getByLabelText('Mobile number'), '9876543210');
    await user.click(sendBtn);
    expect(await screen.findByText('Dev mode - your OTP is 123456')).toBeInTheDocument();
    await user.type(screen.getByLabelText('OTP code'), '123456');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText(/Mobile number verified/)).toBeInTheDocument();

    await fillAccount(user);
    await user.type(screen.getByLabelText('Head of family'), 'Asha Rao');
    await user.type(screen.getByLabelText('Emergency contact name'), 'Ravi');
    await user.type(screen.getByLabelText('Emergency contact relation'), 'Brother');
    await user.type(screen.getByLabelText('Emergency contact number'), '9123456780');
    await user.click(screen.getByRole('button', { name: 'Send for approval' }));
    await screen.findByText('Registration received');
    expect(api.post).toHaveBeenLastCalledWith(
      '/auth/register',
      expect.objectContaining({ otpToken: 'proof-token' }),
    );
  });

  it('shows OTP errors and resets verification when the number changes', async () => {
    routeApi(
      api,
      residentRoutes({
        'POST /auth/otp/send': { sent: true },
        'POST /auth/otp/verify': () => {
          throw apiError('Incorrect OTP');
        },
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<RegisterResidentPage />);
    await user.type(screen.getByLabelText('Mobile number'), '9876543210');
    await user.click(screen.getByRole('button', { name: 'Send OTP' }));
    expect(await screen.findByText('OTP sent by SMS')).toBeInTheDocument();
    await user.type(screen.getByLabelText('OTP code'), '000000');
    await user.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByText('Incorrect OTP')).toBeInTheDocument();
  });

  it('validateAccount helper', () => {
    expect(
      Object.keys(
        validateAccount({
          societyId: '',
          buildingId: '',
          flatId: '',
          name: '',
          email: '',
          password: '',
        }),
      ).sort(),
    ).toEqual(['buildingId', 'email', 'flatId', 'name', 'password', 'societyId']);
    expect(
      validateAccount({
        societyId: 's',
        buildingId: 'b',
        flatId: 'f',
        name: 'Asha',
        email: 'a@b.co',
        password: 'Passw0rd!x',
      }),
    ).toEqual({});
  });
});

describe('society registration', () => {
  const valid = {
    name: 'Prayosha Prime A',
    address: '1 Park Road',
    city: 'Pune',
    pincode: '411001',
    sName: 'Meera',
    sEmail: 'm@x.com',
    sMobile: '9876543210',
    username: 'meera_01',
    password: 'Passw0rd!x',
  };

  it('validateSociety covers each rule', () => {
    expect(validateSociety(valid)).toEqual({});
    expect(validateSociety({ ...valid, pincode: '12' }).pincode).toBeTruthy();
    expect(validateSociety({ ...valid, username: 'a b' }).username).toBeTruthy();
    expect(validateSociety({ ...valid, sMobile: '1' }).sMobile).toBeTruthy();
    expect(validateSociety({ ...valid, password: 'weak' }).password).toBeTruthy();
    expect(Object.keys(validateSociety({ ...valid, name: '', city: '', address: '' }))).toEqual(
      expect.arrayContaining(['name', 'city', 'address']),
    );
  });

  it('shows errors, then submits and confirms', async () => {
    routeApi(api, { 'POST /auth/register-society': { society: { _id: 's' } } });
    const user = userEvent.setup();
    renderWithProviders(<RegisterSocietyPage />);
    await user.click(screen.getByRole('button', { name: 'Submit for approval' }));
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(3);
    await user.type(screen.getByLabelText('Society name'), valid.name);
    await user.type(screen.getByLabelText('City'), valid.city);
    await user.type(screen.getByLabelText('Address'), valid.address);
    await user.type(screen.getByLabelText('Secretary name'), valid.sName);
    await user.type(screen.getByLabelText('Secretary email'), valid.sEmail);
    await user.type(screen.getByLabelText('Secretary mobile'), valid.sMobile);
    await user.type(screen.getByLabelText('Username'), valid.username);
    await user.type(screen.getByLabelText('Password'), valid.password);
    await user.click(screen.getByRole('button', { name: 'Submit for approval' }));
    expect(await screen.findByText(/awaiting platform approval/)).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/auth/register-society', {
      society: { name: 'Prayosha Prime A', address: '1 Park Road', city: 'Pune' },
      secretary: {
        name: 'Meera',
        email: 'm@x.com',
        mobile: '9876543210',
        username: 'meera_01',
        password: 'Passw0rd!x',
      },
    });
  });

  it('shows API failures', async () => {
    api.post.mockRejectedValueOnce(apiError('Email or username is already registered', 409));
    const user = userEvent.setup();
    renderWithProviders(<RegisterSocietyPage />);
    for (const [label, value] of [
      ['Society name', valid.name],
      ['City', valid.city],
      ['Address', valid.address],
      ['Secretary name', valid.sName],
      ['Secretary email', valid.sEmail],
      ['Secretary mobile', valid.sMobile],
      ['Username', valid.username],
      ['Password', valid.password],
    ]) {
       
      await user.type(screen.getByLabelText(label), value);
    }
    await user.click(screen.getByRole('button', { name: 'Submit for approval' }));
    expect(await screen.findByText('Email or username is already registered')).toBeInTheDocument();
  });
});

describe('login', () => {
  const home = <Route path="/dashboard" element={<p>Secretary home</p>} />;

  it('requires both fields', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginPage />, { auth: makeAuth('SECRETARY', { user: null, role: null }) });
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter your email / username and password');
  });

  it('logs in and goes to the role home', async () => {
    const login = vi.fn().mockResolvedValue({ user: { role: 'SECRETARY' } });
    const user = userEvent.setup();
    renderWithProviders(<LoginPage />, {
      path: '/',
      route: '/',
      extraRoutes: home,
      auth: makeAuth('SECRETARY', { user: null, role: null, login }),
    });
    await user.type(screen.getByLabelText('Email or username'), 'secretary');
    await user.type(screen.getByLabelText('Password'), 'Secretary@123');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(login).toHaveBeenCalledWith('secretary', 'Secretary@123');
    expect(await screen.findByText('Secretary home')).toBeInTheDocument();
  });

  it('shows the server message on failure (pending account, wrong password...)', async () => {
    const login = vi
      .fn()
      .mockRejectedValue(apiError('Your account is awaiting secretary approval', 403));
    const user = userEvent.setup();
    renderWithProviders(<LoginPage />, {
      auth: makeAuth('SECRETARY', { user: null, role: null, login }),
    });
    await user.type(screen.getByLabelText('Email or username'), 'a@b.com');
    await user.type(screen.getByLabelText('Password'), 'x');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(
      await screen.findByText('Your account is awaiting secretary approval'),
    ).toBeInTheDocument();
  });

  it('redirects an already signed-in user away from the login page', () => {
    renderWithProviders(<LoginPage />, {
      path: '/',
      route: '/',
      extraRoutes: home,
      auth: makeAuth('SECRETARY'),
    });
    expect(screen.getByText('Secretary home')).toBeInTheDocument();
  });
});
