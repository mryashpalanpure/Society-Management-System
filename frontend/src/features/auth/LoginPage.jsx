import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { homePathFor, useAuth } from '../../context/AuthContext';
import { errorMessage } from '../../lib/api';
import { Button, Field, FormError } from '../../components/ui';
import AuthShell from './AuthShell';

export default function LoginPage() {
  const { user, role, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ login: '', password: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from || homePathFor(role)} replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (!form.login.trim() || !form.password) {
      setError('Enter your email / username and password');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const me = await login(form.login.trim(), form.password);
      navigate(location.state?.from || homePathFor(me.user.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Residents sign in with email, secretaries with username."
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <FormError error={error} />
        <Field
          label="Email or username"
          autoComplete="username"
          value={form.login}
          onChange={(e) => setForm({ ...form, login: e.target.value })}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <Button type="submit" className="w-full" loading={busy}>
          Sign in
        </Button>
      </form>
      <div className="mt-8 space-y-2 text-sm text-ink-500">
        <p>
          New resident?{' '}
          <Link className="font-semibold text-brand-700 underline" to="/register">
            Register your flat
          </Link>
        </p>
        <p>
          Managing a society?{' '}
          <Link className="font-semibold text-brand-700 underline" to="/register-society">
            Register your society
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
