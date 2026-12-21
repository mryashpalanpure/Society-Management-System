import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { get, post, errorMessage } from '../../lib/api';
import {
  familyPayload,
  hasErrors,
  validateEmail,
  validateFamilyForm,
  validatePassword,
  validateRequired,
} from '../../lib/validation';
import FamilyForm, { emptyFamilyValues } from '../../components/FamilyForm';
import { Button, Field, FormError, Select } from '../../components/ui';
import AuthShell from './AuthShell';

const initialAccount = {
  societyId: '',
  buildingName: '',
  flatNumber: '',
  name: '',
  email: '',
  username: '',
  password: '',
};

export function validateAccount(a) {
  const errors = {};
  if (!a.societyId) errors.societyId = 'Select your society';
  if (!a.buildingName.trim()) errors.buildingName = 'Enter your building name';
  if (!a.flatNumber.trim()) errors.flatNumber = 'Enter your flat number';
  const checks = {
    name: validateRequired(a.name, 'Your name'),
    email: validateEmail(a.email),
    password: validatePassword(a.password),
  };
  if (!/^[a-zA-Z0-9_.]{4,30}$/.test((a.username || '').trim()))
    checks.username = 'Username: 4-30 letters, numbers, dot or underscore';
  Object.entries(checks).forEach(([k, msg]) => msg && (errors[k] = msg));
  return errors;
}

export default function RegisterResidentPage() {
  const [account, setAccount] = useState(initialAccount);
  const [family, setFamily] = useState(emptyFamilyValues());
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const societies = useQuery({
    queryKey: ['public', 'societies'],
    queryFn: () => get('/public/societies'),
  });

  const setAcc = (key) => (e) => setAccount({ ...account, [key]: e.target.value });
  const patchFamily = (patch) => {
    setFamily({ ...family, ...patch });
  };

  const submit = async (e) => {
    e.preventDefault();
    const found = { ...validateAccount(account) };
    const familyErrors = validateFamilyForm(family);
    setErrors({ ...found, family: familyErrors });
    if (hasErrors(found) || hasErrors(familyErrors)) return;
    setBusy(true);
    setApiError('');
    try {
      await post('/auth/register', {
        societyId: account.societyId,
        buildingName: account.buildingName.trim(),
        flatNumber: account.flatNumber.trim(),
        name: account.name.trim(),
        email: account.email.trim(),
        username: account.username.trim(),
        password: account.password,
        ...familyPayload(family),
      });
      setDone(true);
    } catch (err) {
      setApiError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthShell title="Registration complete">
        <div className="card space-y-3">
          <p className="font-semibold text-emerald-700">Your account is registered and active.</p>
          <p className="text-ink-500">
            You can sign in right away with your email or username and password.
          </p>
          <Link className="font-semibold text-brand-700 underline" to="/login">
            Go to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Register your flat"
      subtitle="Select your society, enter your building and flat details, then tell us about your family."
      wide
    >
      <form onSubmit={submit} noValidate className="space-y-8">
        <FormError error={apiError} />
        <fieldset className="grid gap-4 sm:grid-cols-3">
          <legend className="mb-2 font-display text-lg font-bold">Where do you live?</legend>
          <Select
            label="Society"
            value={account.societyId}
            error={errors.societyId}
            onChange={setAcc('societyId')}
          >
            <option value="">{societies.isPending ? 'Loading…' : 'Select society'}</option>
            {(societies.data || []).map((s) => (
              <option key={s._id} value={s._id}>
                {s.name} - {s.city}
              </option>
            ))}
          </Select>
          <Field
            label="Building name"
            placeholder="e.g. A1"
            maxLength={40}
            value={account.buildingName}
            error={errors.buildingName}
            onChange={setAcc('buildingName')}
          />
          <Field
            label="Flat number"
            placeholder="e.g. 101"
            maxLength={10}
            value={account.flatNumber}
            error={errors.flatNumber}
            onChange={setAcc('flatNumber')}
          />
        </fieldset>

        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 font-display text-lg font-bold">Your account</legend>
          <Field
            label="Your full name"
            value={account.name}
            error={errors.name}
            onChange={setAcc('name')}
          />
          <Field
            label="Email"
            type="email"
            autoComplete="email"
            value={account.email}
            error={errors.email}
            onChange={setAcc('email')}
          />
          <Field
            label="Username"
            autoComplete="username"
            value={account.username}
            error={errors.username}
            onChange={setAcc('username')}
          />
          <Field
            label="Password"
            type="password"
            autoComplete="new-password"
            value={account.password}
            error={errors.password}
            onChange={setAcc('password')}
          />
        </fieldset>

        <FamilyForm values={family} onChange={patchFamily} errors={errors.family || {}} />

        <div className="flex items-center gap-4">
          <Button type="submit" loading={busy}>
            Register flat
          </Button>
          <Link className="text-sm font-semibold text-brand-700 underline" to="/login">
            I already have an account
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
