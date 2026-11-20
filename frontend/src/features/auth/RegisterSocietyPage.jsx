import { useState } from 'react';
import { Link } from 'react-router-dom';
import { post, errorMessage } from '../../lib/api';
import {
  hasErrors,
  validateEmail,
  validateMobile,
  validatePassword,
  validateRequired,
} from '../../lib/validation';
import { Button, Field, FormError } from '../../components/ui';
import AuthShell from './AuthShell';

const initial = {
  name: '',
  address: '',
  city: '',
  pincode: '',
  sName: '',
  sEmail: '',
  sMobile: '',
  username: '',
  password: '',
};

export function validateSociety(v) {
  const errors = {};
  const checks = {
    name: validateRequired(v.name, 'Society name'),
    address: validateRequired(v.address, 'Address', 5),
    city: validateRequired(v.city, 'City'),
    sName: validateRequired(v.sName, 'Secretary name'),
    sEmail: validateEmail(v.sEmail),
    sMobile: validateMobile(v.sMobile),
    password: validatePassword(v.password),
  };
  if (v.pincode && !/^\d{6}$/.test(v.pincode)) checks.pincode = 'Pincode must be 6 digits';
  if (!/^[a-zA-Z0-9_.]{4,30}$/.test(v.username))
    checks.username = 'Username: 4-30 letters, numbers, dot or underscore';
  Object.entries(checks).forEach(([k, msg]) => msg && (errors[k] = msg));
  return errors;
}

export default function RegisterSocietyPage() {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const found = validateSociety(form);
    setErrors(found);
    if (hasErrors(found)) return;
    setBusy(true);
    setApiError('');
    try {
      await post('/auth/register-society', {
        society: {
          name: form.name.trim(),
          address: form.address.trim(),
          city: form.city.trim(),
          ...(form.pincode ? { pincode: form.pincode } : {}),
        },
        secretary: {
          name: form.sName.trim(),
          email: form.sEmail.trim(),
          mobile: form.sMobile,
          username: form.username.trim(),
          password: form.password,
        },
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
      <AuthShell title="Society submitted">
        <div className="card space-y-3">
          <p className="font-semibold text-emerald-700">
            Thank you! Your society is awaiting platform approval.
          </p>
          <p className="text-ink-500">
            You will get an email once it is approved. After that you can sign in and add your
            buildings and flats.
          </p>
          <Link className="font-semibold text-brand-700 underline" to="/login">
            Back to sign in
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title="Register your society"
      subtitle="The platform admin reviews every society before it goes live."
      wide
    >
      <form onSubmit={submit} noValidate className="space-y-8">
        <FormError error={apiError} />
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 font-display text-lg font-bold">Society</legend>
          <Field
            label="Society name"
            value={form.name}
            error={errors.name}
            onChange={set('name')}
          />
          <Field label="City" value={form.city} error={errors.city} onChange={set('city')} />
          <Field
            label="Address"
            className="sm:col-span-2"
            value={form.address}
            error={errors.address}
            onChange={set('address')}
          />
          <Field
            label="Pincode (optional)"
            inputMode="numeric"
            maxLength={6}
            value={form.pincode}
            error={errors.pincode}
            onChange={set('pincode')}
          />
        </fieldset>
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className="mb-2 font-display text-lg font-bold">Secretary</legend>
          <Field
            label="Secretary name"
            value={form.sName}
            error={errors.sName}
            onChange={set('sName')}
          />
          <Field
            label="Secretary email"
            type="email"
            value={form.sEmail}
            error={errors.sEmail}
            onChange={set('sEmail')}
          />
          <Field
            label="Secretary mobile"
            type="tel"
            inputMode="numeric"
            maxLength={10}
            value={form.sMobile}
            error={errors.sMobile}
            onChange={set('sMobile')}
          />
          <Field
            label="Username"
            autoComplete="username"
            value={form.username}
            error={errors.username}
            onChange={set('username')}
          />
          <Field
            label="Password"
            type="password"
            autoComplete="new-password"
            className="sm:col-span-2"
            value={form.password}
            error={errors.password}
            onChange={set('password')}
          />
        </fieldset>
        <div className="flex items-center gap-4">
          <Button type="submit" loading={busy}>
            Submit for approval
          </Button>
          <Link className="text-sm font-semibold text-brand-700 underline" to="/login">
            I already have an account
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
