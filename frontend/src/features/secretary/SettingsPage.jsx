import { useEffect, useState } from 'react';
import { errorMessage, put, toFormData } from '../../lib/api';
import { useGet, useMutate } from '../../hooks/useApi';
import { IFSC_REGEX } from '../../lib/validation';
import SecureFile from '../../components/SecureFile';
import { Async, Button, Card, Field, FormError, PageHeader } from '../../components/ui';

const blank = { accountName: '', accountNumber: '', ifsc: '', bankName: '', upiId: '' };

export function validateBank(f) {
  const errors = {};
  if (f.accountName.trim().length < 2) errors.accountName = 'Account name is required';
  if (!/^\d{9,18}$/.test(f.accountNumber))
    errors.accountNumber = 'Account number must be 9-18 digits';
  if (!IFSC_REGEX.test(f.ifsc)) errors.ifsc = 'Enter a valid IFSC (e.g. SBIN0001234)';
  if (f.bankName.trim().length < 2) errors.bankName = 'Bank name is required';
  if (f.upiId && !/^[\w.-]{2,}@[a-zA-Z]{2,}$/.test(f.upiId))
    errors.upiId = 'Enter a valid UPI id (name@bank)';
  return errors;
}

function BankForm({ society }) {
  const [form, setForm] = useState({ ...blank, ...(society.bankDetails || {}) });
  const [qr, setQr] = useState(null);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => setForm({ ...blank, ...(society.bankDetails || {}) }), [society]);

  const save = useMutate((fields) => put('/society/bank-details', toFormData(fields)), {
    invalidate: [['society']],
    onSuccess: () => {
      setSaved(true);
      setApiError('');
    },
    onError: (e) => {
      setSaved(false);
      setApiError(errorMessage(e));
    },
  });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const found = validateBank(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    save.mutate({ ...form, ifsc: form.ifsc.toUpperCase(), qr });
  };

  return (
    <Card>
      <form onSubmit={submit} noValidate className="space-y-4">
        <FormError error={apiError} />
        {saved && (
          <p
            role="status"
            className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
          >
            Saved. Residents see these details on every collection.
          </p>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Account holder name"
            value={form.accountName}
            error={errors.accountName}
            onChange={set('accountName')}
          />
          <Field
            label="Bank name"
            value={form.bankName}
            error={errors.bankName}
            onChange={set('bankName')}
          />
          <Field
            label="Account number"
            inputMode="numeric"
            value={form.accountNumber}
            error={errors.accountNumber}
            onChange={set('accountNumber')}
          />
          <Field label="IFSC code" value={form.ifsc} error={errors.ifsc} onChange={set('ifsc')} />
          <Field
            label="UPI id (optional)"
            value={form.upiId || ''}
            error={errors.upiId}
            onChange={set('upiId')}
          />
          <Field
            label="UPI QR code image (optional)"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setQr(e.target.files[0] || null)}
          />
        </div>
        {society.upiQrKey && (
          <div>
            <p className="mb-1 text-sm font-semibold text-ink-700">Current QR code</p>
            <SecureFile fileKey={society.upiQrKey} alt="Society UPI QR code" />
          </div>
        )}
        <Button type="submit" loading={save.isPending}>
          Save payment details
        </Button>
      </form>
    </Card>
  );
}

export default function SettingsPage() {
  const query = useGet(['society'], '/society');
  return (
    <>
      <PageHeader
        title="Bank details & UPI"
        subtitle="Shown to residents on every collection so they know where to pay."
      />
      <Async query={query}>{(society) => <BankForm society={society} />}</Async>
    </>
  );
}
