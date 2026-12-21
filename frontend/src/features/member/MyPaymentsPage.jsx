import { useState } from 'react';
import { downloadFile, errorMessage, post, toFormData } from '../../lib/api';
import { useGet, useMutate } from '../../hooks/useApi';
import { validateUtr } from '../../lib/validation';
import { formatDate, formatINR, labelize } from '../../lib/format';
import SecureFile from '../../components/SecureFile';
import {
  Async,
  Button,
  Card,
  EmptyState,
  Field,
  FormError,
  PageHeader,
  Select,
  StatusBadge,
} from '../../components/ui';

const MAX_BYTES = 5 * 1024 * 1024;
const METHODS = ['UPI', 'BANK_TRANSFER', 'CASH', 'CHEQUE', 'OTHER'];

export function validatePaymentForm({ utr, file }) {
  const errors = {};
  const utrError = validateUtr(utr);
  if (utrError) errors.utr = utrError;
  if (!file) errors.file = 'Attach a screenshot of the payment';
  else if (file.size > MAX_BYTES) errors.file = 'Screenshot must be 5 MB or smaller';
  else if (!/^(image\/(jpeg|png|webp)|application\/pdf)$/.test(file.type))
    errors.file = 'Only JPG, PNG, WEBP or PDF files';
  return errors;
}

function BankInfo({ info }) {
  if (!info?.bankDetails && !info?.upiQrKey)
    return (
      <p className="text-sm text-ink-500">Your secretary has not added payment details yet.</p>
    );
  const b = info.bankDetails || {};
  return (
    <div className="grid gap-4 rounded-xl bg-brand-50 p-4 sm:grid-cols-[1fr_auto]">
      <dl className="space-y-1 text-sm">
        {[
          ['Account name', b.accountName],
          ['Bank', b.bankName],
          ['Account no.', b.accountNumber],
          ['IFSC', b.ifsc],
          ['UPI id', b.upiId],
        ].map(
          ([label, value]) =>
            value && (
              <div key={label} className="flex gap-2">
                <dt className="w-28 font-semibold text-ink-500">{label}</dt>
                <dd className="font-semibold">{value}</dd>
              </div>
            ),
        )}
      </dl>
      {info.upiQrKey && (
        <SecureFile fileKey={info.upiQrKey} alt="UPI QR code" className="max-h-48" />
      )}
    </div>
  );
}

export function PayPanel({ payment, onDone }) {
  const [utr, setUtr] = useState('');
  const [method, setMethod] = useState('UPI');
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const collectionId = payment.collectionId?._id;
  const info = useGet(['collection', collectionId], `/collections/${collectionId}`);
  const submit = useMutate(
    (fields) => post(`/payments/${payment._id}/submit`, toFormData(fields)),
    {
      invalidate: [['my-payments'], ['collections'], ['collection']],
      onSuccess: (updated) => onDone?.(updated),
      onError: (e) => setApiError(errorMessage(e)),
    },
  );

  const send = (e) => {
    e.preventDefault();
    const found = validatePaymentForm({ utr, file });
    setErrors(found);
    if (Object.keys(found).length) return;
    setApiError('');
    submit.mutate({ utr: utr.trim(), method, screenshot: file });
  };

  return (
    <div className="mt-4 space-y-4 border-t border-ink-100 pt-4">
      <h4 className="font-display text-base font-bold">
        1. Pay {formatINR(payment.amount)} using any method
      </h4>
      <Async query={info}>{(c) => <BankInfo info={c.paymentInfo} />}</Async>
      <h4 className="font-display text-base font-bold">2. Upload your proof</h4>
      <form onSubmit={send} noValidate className="space-y-4">
        <FormError error={apiError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Transaction / UTR id"
            value={utr}
            error={errors.utr}
            onChange={(e) => setUtr(e.target.value)}
          />
          <Select label="Paid via" value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {labelize(m)}
              </option>
            ))}
          </Select>
        </div>
        <Field
          label="Payment screenshot"
          type="file"
          accept="image/jpeg,image/png,image/webp,application/pdf"
          error={errors.file}
          onChange={(e) => setFile(e.target.files[0] || null)}
        />
        <Button type="submit" loading={submit.isPending}>
          Pay &amp; get receipt
        </Button>
      </form>
    </div>
  );
}

function PaymentCard({ payment }) {
  const [open, setOpen] = useState(false);
  const [paidInfo, setPaidInfo] = useState(null);
  const [error, setError] = useState('');
  const effectiveStatus = paidInfo?.status || payment.status;
  const effectiveReceiptNo = paidInfo?.receiptNo || payment.receiptNo;
  const effectiveUtr = paidInfo?.utr || payment.utr;
  const canPay = ['PENDING', 'OVERDUE'].includes(effectiveStatus);
  const receipt = () =>
    downloadFile(
      `/payments/${payment._id}/receipt`,
      `${effectiveReceiptNo || 'receipt'}.pdf`,
    ).catch((e) => setError(errorMessage(e)));

  return (
    <Card>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-ink-900">{payment.collectionId?.title}</h3>
          <p className="text-sm text-ink-500">Due {formatDate(payment.dueDate)}</p>
        </div>
        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:gap-1">
          <p className="font-display text-xl font-extrabold tabular-nums text-ink-900">
            {formatINR(payment.amount)}
          </p>
          <StatusBadge status={effectiveStatus} />
        </div>
      </div>
      {paidInfo && (
        <p
          role="status"
          className="mt-3 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800"
        >
          Payment completed! Receipt {effectiveReceiptNo} is ready to download.
        </p>
      )}
      {!paidInfo && effectiveStatus === 'PAID' && (effectiveReceiptNo || effectiveUtr) && (
        <p className="mt-2 text-xs text-ink-500">
          {effectiveUtr ? `UTR ${effectiveUtr}` : ''}
          {effectiveUtr && effectiveReceiptNo ? ' · ' : ''}
          {effectiveReceiptNo ? `Receipt ${effectiveReceiptNo}` : ''}
        </p>
      )}
      <FormError error={error} />
      <div className="mt-4 flex flex-wrap gap-2">
        {canPay && (
          <Button aria-expanded={open} onClick={() => setOpen(!open)}>
            Pay now
          </Button>
        )}
        {effectiveStatus === 'PAID' && (
          <Button variant="accent" onClick={receipt}>
            Download receipt
          </Button>
        )}
      </div>
      {open && canPay && (
        <PayPanel
          payment={payment}
          onDone={(updated) => {
            setPaidInfo(updated || { status: 'PAID' });
            setOpen(false);
          }}
        />
      )}
    </Card>
  );
}

export default function MyPaymentsPage() {
  const query = useGet(['my-payments'], '/payments/mine');
  return (
    <>
      <PageHeader
        title="My payments"
        subtitle="Dues for your flat. Pay by any method, then upload the proof."
      />
      <Async
        query={query}
        empty={
          <EmptyState
            title="Nothing to pay right now"
            hint="New collections created by your secretary will show up here."
          />
        }
      >
        {(list) => (
          <div className="space-y-4">
            {list.map((p) => (
              <PaymentCard key={p._id} payment={p} />
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
