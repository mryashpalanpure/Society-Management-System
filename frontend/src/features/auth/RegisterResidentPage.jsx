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

/** Optional mobile OTP verification, shown under the mobile field. */
export function MobileOtp({ mobile, verified, onVerified }) {
  const [code, setCode] = useState('');
  const [hint, setHint] = useState('');
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  if (verified)
    return <p className="mt-2 text-sm font-semibold text-emerald-700">✓ Mobile number verified</p>;

  const send = async () => {
    setError('');
    try {
      const res = await post('/auth/otp/send', { mobile });
      setSent(true);
      setHint(res.devOtp ? `Dev mode - your OTP is ${res.devOtp}` : 'OTP sent by SMS');
    } catch (err) {
      setError(errorMessage(err));
    }
  };
  const verify = async () => {
    setError('');
    try {
      const res = await post('/auth/otp/verify', { mobile, code });
      onVerified(res.otpToken);
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="mt-3 space-y-2 rounded-xl bg-ink-50 p-3">
      <p className="text-sm text-ink-500">Optional: verify this number with an OTP.</p>
      <Button variant="secondary" onClick={send} disabled={!/^[6-9]\d{9}$/.test(mobile)}>
        Send OTP
      </Button>
      {sent && (
        <div className="flex flex-wrap items-end gap-2">
          <Field
            label="OTP code"
            inputMode="numeric"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <Button onClick={verify} disabled={code.length !== 6}>
            Verify
          </Button>
        </div>
      )}
      {hint && <p className="text-xs text-ink-500">{hint}</p>}
      <FormError error={error} />
    </div>
  );
}

const initialAccount = {
  societyId: '',
  buildingId: '',
  flatId: '',
  name: '',
  email: '',
  password: '',
};

export function validateAccount(a) {
  const errors = {};
  if (!a.societyId) errors.societyId = 'Select your society';
  if (!a.buildingId) errors.buildingId = 'Select your building';
  if (!a.flatId) errors.flatId = 'Select your flat';
  const checks = {
    name: validateRequired(a.name, 'Your name'),
    email: validateEmail(a.email),
    password: validatePassword(a.password),
  };
  Object.entries(checks).forEach(([k, msg]) => msg && (errors[k] = msg));
  return errors;
}

export default function RegisterResidentPage() {
  const [account, setAccount] = useState(initialAccount);
  const [family, setFamily] = useState(emptyFamilyValues());
  const [otpToken, setOtpToken] = useState('');
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const societies = useQuery({
    queryKey: ['public', 'societies'],
    queryFn: () => get('/public/societies'),
  });
  const buildings = useQuery({
    queryKey: ['public', 'buildings', account.societyId],
    queryFn: () => get(`/public/societies/${account.societyId}/buildings`),
    enabled: Boolean(account.societyId),
  });
  const flats = useQuery({
    queryKey: ['public', 'flats', account.buildingId],
    queryFn: () =>
      get(`/public/societies/${account.societyId}/buildings/${account.buildingId}/flats`),
    enabled: Boolean(account.buildingId),
  });

  const setAcc = (key) => (e) => setAccount({ ...account, [key]: e.target.value });
  const pickSociety = (e) =>
    setAccount({ ...account, societyId: e.target.value, buildingId: '', flatId: '' });
  const pickBuilding = (e) => setAccount({ ...account, buildingId: e.target.value, flatId: '' });
  const patchFamily = (patch) => {
    setFamily({ ...family, ...patch });
    if (patch.mobile !== undefined) setOtpToken('');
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
        buildingId: account.buildingId,
        flatId: account.flatId,
        name: account.name.trim(),
        email: account.email.trim(),
        password: account.password,
        ...(otpToken ? { otpToken } : {}),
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
      <AuthShell title="Registration received">
        <div className="card space-y-3">
          <p className="font-semibold text-emerald-700">Your secretary will review your request.</p>
          <p className="text-ink-500">
            You can sign in as soon as it is approved - you will get an email and an in-app alert.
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
      title="Register your flat"
      subtitle="Pick your society, building and flat, then tell us about your family."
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
            onChange={pickSociety}
          >
            <option value="">{societies.isPending ? 'Loading…' : 'Select society'}</option>
            {(societies.data || []).map((s) => (
              <option key={s._id} value={s._id}>
                {s.name} - {s.city}
              </option>
            ))}
          </Select>
          <Select
            label="Building"
            value={account.buildingId}
            error={errors.buildingId}
            onChange={pickBuilding}
            disabled={!account.societyId}
          >
            <option value="">Select building</option>
            {(buildings.data || []).map((b) => (
              <option key={b._id} value={b._id}>
                {b.name}
              </option>
            ))}
          </Select>
          <Select
            label="Flat"
            value={account.flatId}
            error={errors.flatId}
            onChange={setAcc('flatId')}
            disabled={!account.buildingId}
          >
            <option value="">Select flat</option>
            {(flats.data || []).map((f) => (
              <option key={f._id} value={f._id} disabled={f.occupied}>
                {f.number}
                {f.occupied ? ' (taken)' : ''}
              </option>
            ))}
          </Select>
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
            label="Password"
            type="password"
            autoComplete="new-password"
            className="sm:col-span-2"
            value={account.password}
            error={errors.password}
            onChange={setAcc('password')}
          />
        </fieldset>

        <FamilyForm values={family} onChange={patchFamily} errors={errors.family || {}}>
          <MobileOtp mobile={family.mobile} verified={Boolean(otpToken)} onVerified={setOtpToken} />
        </FamilyForm>

        <div className="flex items-center gap-4">
          <Button type="submit" loading={busy}>
            Send for approval
          </Button>
          <Link className="text-sm font-semibold text-brand-700 underline" to="/login">
            I already have an account
          </Link>
        </div>
      </form>
    </AuthShell>
  );
}
