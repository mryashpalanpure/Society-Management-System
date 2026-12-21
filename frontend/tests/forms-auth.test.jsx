import { useState } from 'react';
import { screen } from '@testing-library/react';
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

const residentRoutes = (extra = {}) => ({
  '/public/societies': societies,
  ...extra,
});

async function fillAccount(user) {
  await screen.findByRole('option', { name: /Prayosha Prime A/ });
  await user.selectOptions(await screen.findByLabelText('Society'), 's1');
  await user.type(screen.getByLabelText('Building name'), 'A1');
  await user.type(screen.getByLabelText('Flat number'), '101');
  await user.type(screen.getByLabelText('Your full name'), 'Asha Rao');
  await user.type(screen.getByLabelText('Email'), 'asha@example.com');
  await user.type(screen.getByLabelText('Username'), 'asha_rao');
  await user.type(screen.getByLabelText('Password'), 'Passw0rd!x');
}

describe('resident registration', () => {
  it('uses text inputs for building name and flat number (no building/flat dropdowns)', async () => {
    routeApi(api, residentRoutes());
    renderWithProviders(<RegisterResidentPage />);
    await screen.findByRole('option', { name: /Prayosha Prime A/ });
    expect(screen.getByRole('textbox', { name: 'Building name' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Flat number' })).toBeInTheDocument();
  });

  it('blocks submission and shows errors when compulsory fields are empty', async () => {
    routeApi(api, residentRoutes());
    const user = userEvent.setup();
    renderWithProviders(<RegisterResidentPage />);
    await user.click(screen.getByRole('button', { name: 'Register flat' }));
    const text = screen
      .getAllByRole('alert')
      .map((a) => a.textContent)
      .join(' | ');
    expect(text).toContain('Select your society');
    expect(text).toContain('Enter your building name');
    expect(text).toContain('Enter your flat number');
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
    await user.click(screen.getByRole('button', { name: 'Register flat' }));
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
    await user.click(screen.getByRole('button', { name: 'Register flat' }));
    expect(await screen.findByText('Must differ from your own number')).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('submits a complete registration and activates immediately', async () => {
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
    await user.click(screen.getByRole('button', { name: 'Register flat' }));

    expect(await screen.findByText('Registration complete')).toBeInTheDocument();
    expect(screen.getByText(/registered and active/i)).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/auth/register', {
      societyId: 's1',
      buildingName: 'A1',
      flatNumber: '101',
      name: 'Asha Rao',
      email: 'asha@example.com',
      username: 'asha_rao',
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
    await user.click(screen.getByRole('button', { name: 'Register flat' }));
    expect(
      await screen.findByText('This flat already has a registered resident'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Registration complete')).not.toBeInTheDocument();
  });

  it('registers directly with a mandatory mobile number and no OTP controls', async () => {
    routeApi(
      api,
      residentRoutes({
        'POST /auth/register': { _id: 'u1' },
      }),
    );
    const user = userEvent.setup();
    renderWithProviders(<RegisterResidentPage />);
    expect(screen.queryByRole('button', { name: 'Send OTP' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('OTP code')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Verify' })).not.toBeInTheDocument();

    await fillAccount(user);
    await user.type(screen.getByLabelText('Mobile number'), '9876543210');
    await user.type(screen.getByLabelText('Head of family'), 'Asha Rao');
    await user.type(screen.getByLabelText('Emergency contact name'), 'Ravi');
    await user.type(screen.getByLabelText('Emergency contact relation'), 'Brother');
    await user.type(screen.getByLabelText('Emergency contact number'), '9123456780');
    await user.click(screen.getByRole('button', { name: 'Register flat' }));
    await screen.findByText('Registration complete');
    expect(api.post).toHaveBeenLastCalledWith(
      '/auth/register',
      expect.objectContaining({ mobile: '9876543210' }),
    );
    expect(api.post.mock.calls.at(-1)[1]).not.toHaveProperty('otpToken');
  });

  it('validateAccount helper', () => {
    expect(
      Object.keys(
        validateAccount({
          societyId: '',
          buildingName: '',
          flatNumber: '',
          name: '',
          email: '',
          username: '',
          password: '',
        }),
      ).sort(),
    ).toEqual(['buildingName', 'email', 'flatNumber', 'name', 'password', 'societyId', 'username']);
    expect(
      validateAccount({
        societyId: 's',
        buildingName: 'A1',
        flatNumber: '101',
        name: 'Asha',
        email: 'a@b.co',
        username: 'asha_rao',
        password: 'Passw0rd!x',
      }),
    ).toEqual({});
  });

  it('toggles password visibility on login and registration forms', async () => {
    const user = userEvent.setup();
    renderWithProviders(<LoginPage />, { auth: makeAuth('SECRETARY', { user: null, role: null }) });
    const pw = screen.getByLabelText('Password');
    expect(pw).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(pw).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(pw).toHaveAttribute('type', 'password');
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
    await user.click(screen.getByRole('button', { name: 'Register society' }));
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(3);
    await user.type(screen.getByLabelText('Society name'), valid.name);
    await user.type(screen.getByLabelText('City'), valid.city);
    await user.type(screen.getByLabelText('Address'), valid.address);
    await user.type(screen.getByLabelText('Secretary name'), valid.sName);
    await user.type(screen.getByLabelText('Secretary email'), valid.sEmail);
    await user.type(screen.getByLabelText('Secretary mobile'), valid.sMobile);
    await user.type(screen.getByLabelText('Username'), valid.username);
    await user.type(screen.getByLabelText('Password'), valid.password);
    await user.click(screen.getByRole('button', { name: 'Register society' }));
    expect(await screen.findByText(/registered and ready to use/)).toBeInTheDocument();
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
    await user.click(screen.getByRole('button', { name: 'Register society' }));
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
