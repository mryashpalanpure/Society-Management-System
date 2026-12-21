import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { errorMessage, patch } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { familyPayload, hasErrors, validateFamilyForm } from '../../lib/validation';
import FamilyForm, { valuesFromUser } from '../../components/FamilyForm';
import { Button, Card, FormError, PageHeader } from '../../components/ui';

export default function ProfilePage() {
  const { user, refresh } = useAuth();
  const queryClient = useQueryClient();
  const [values, setValues] = useState(() => valuesFromUser(user));
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const found = validateFamilyForm(values);
    setErrors(found);
    setSaved(false);
    if (hasErrors(found)) return;
    setBusy(true);
    setApiError('');
    try {
      await patch('/members/me', familyPayload(values));
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['members'] }),
        queryClient.invalidateQueries({ queryKey: ['emergency'] }),
      ]);
      await refresh();
      setSaved(true);
    } catch (err) {
      setApiError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader
        title="My family"
        subtitle="Keep your family and emergency contact up to date - visible to your society members and secretary in an emergency."
      />
      {(user?.username || user?.email) && (
        <Card className="mb-6">
          <h2 className="mb-2 text-lg font-bold">Account details</h2>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            {user?.username && (
              <div>
                <dt className="font-semibold text-ink-500">Username</dt>
                <dd>{user.username}</dd>
              </div>
            )}
            {user?.email && (
              <div>
                <dt className="font-semibold text-ink-500">Email</dt>
                <dd>{user.email}</dd>
              </div>
            )}
          </dl>
        </Card>
      )}
      <Card>
        <form onSubmit={submit} noValidate className="space-y-6">
          <FormError error={apiError} />
          {saved && (
            <p
              role="status"
              className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
            >
              Your details were saved.
            </p>
          )}
          <FamilyForm
            values={values}
            onChange={(patchValues) => setValues({ ...values, ...patchValues })}
            errors={errors}
          />
          <Button type="submit" loading={busy}>
            Save changes
          </Button>
        </form>
      </Card>
    </>
  );
}
