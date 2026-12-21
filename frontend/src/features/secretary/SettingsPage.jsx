import { useEffect, useRef, useState } from 'react';
import { errorMessage, put, toFormData } from '../../lib/api';
import { useGet, useMutate } from '../../hooks/useApi';
import { IFSC_REGEX } from '../../lib/validation';
import SecureFile from '../../components/SecureFile';
import { Async, Button, Card, Field, FormError, PageHeader } from '../../components/ui';

const blank = { accountName: '', accountNumber: '', ifsc: '', bankName: '', upiId: '' };
const MAX_QR_BYTES = 5 * 1024 * 1024;
const UPI_REGEX = /^[\w.-]{2,}@[a-zA-Z0-9.-]{2,}$/;

export function validateBank(f) {
  const errors = {};
  const accountNumber = String(f.accountNumber || '').replace(/\s+/g, '');
  const ifsc = String(f.ifsc || '').trim();
  const upiId = String(f.upiId || '').trim();
  if (String(f.accountName || '').trim().length < 2) errors.accountName = 'Account name is required';
  if (!/^\d{9,18}$/.test(accountNumber))
    errors.accountNumber = 'Account number must be 9-18 digits';
  if (!IFSC_REGEX.test(ifsc)) errors.ifsc = 'Enter a valid IFSC (e.g. SBIN0001234)';
  if (String(f.bankName || '').trim().length < 2) errors.bankName = 'Bank name is required';
  if (upiId && !UPI_REGEX.test(upiId)) errors.upiId = 'Enter a valid UPI id (name@bank)';
  return errors;
}

function BankForm({ society }) {
  const [form, setForm] = useState({ ...blank, ...(society.bankDetails || {}) });
  const [qr, setQr] = useState(null);
  const [qrPreview, setQrPreview] = useState(null);
  const [qrError, setQrError] = useState('');
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const [saved, setSaved] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    setForm({ ...blank, ...(society.bankDetails || {}) });
  }, [society]);

  useEffect(() => {
    if (!qr) {
      setQrPreview(null);
      return undefined;
    }
    const url = URL.createObjectURL(qr);
    setQrPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [qr]);

  const save = useMutate((fields) => put('/society/bank-details', toFormData(fields)), {
    invalidate: [['society'], ['collection']],
    onSuccess: () => {
      setSaved(true);
      setApiError('');
      setQr(null);
      setQrError('');
      if (fileRef.current) fileRef.current.value = '';
    },
    onError: (e) => {
      setSaved(false);
      setApiError(errorMessage(e));
    },
  });
  const set = (key) => (e) => setForm((prev) => ({ ...prev, [key]: e.target.value }));

  const onFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setQr(null);
      setQrError('');
      return;
    }
    if (!/^image\/(jpeg|jpg|png|webp)$/.test(file.type)) {
      setQr(null);
      setQrError('Only JPG, PNG or WEBP images are allowed');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_QR_BYTES) {
      setQr(null);
      setQrError('QR image must be 5 MB or smaller');
      e.target.value = '';
      return;
    }
    setQrError('');
    setQr(file);
  };

  const submit = (e) => {
    e.preventDefault();
    const cleaned = {
      accountName: form.accountName.trim(),
      bankName: form.bankName.trim(),
      accountNumber: form.accountNumber.replace(/\s+/g, ''),
      ifsc: form.ifsc.trim().toUpperCase(),
      upiId: (form.upiId || '').trim(),
    };
    const found = validateBank(cleaned);
    setErrors(found);
    if (Object.keys(found).length || qrError) return;
    save.mutate({ ...cleaned, qr });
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
            ref={fileRef}
            label="UPI QR code image (optional)"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            error={qrError}
            onChange={onFileChange}
          />
        </div>
        {(qrPreview || society.upiQrKey) && (
          <div className="flex flex-wrap gap-6">
            {qrPreview && (
              <div>
                <p className="mb-1 text-sm font-semibold text-ink-700">Selected QR code preview</p>
                <img
                  src={qrPreview}
                  alt="Selected UPI QR code preview"
                  className="max-h-72 rounded-xl border border-brand-200 object-contain"
                />
              </div>
            )}
            {society.upiQrKey && (
              <div>
                <p className="mb-1 text-sm font-semibold text-ink-700">Current QR code</p>
                <SecureFile fileKey={society.upiQrKey} alt="Society UPI QR code" />
              </div>
            )}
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
