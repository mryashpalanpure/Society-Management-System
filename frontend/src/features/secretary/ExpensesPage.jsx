import { useState } from 'react';
import { del, errorMessage, post, toFormData } from '../../lib/api';
import { useGetPage, useMutate } from '../../hooks/useApi';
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
} from '../../components/ui';

const CATEGORIES = [
  'SECURITY',
  'CLEANING',
  'ELECTRICITY',
  'WATER',
  'REPAIRS',
  'SALARY',
  'FESTIVAL',
  'OTHER',
];
const MAX_BYTES = 5 * 1024 * 1024;
const blank = { title: '', category: 'OTHER', amount: '', spentOn: '', notes: '' };

export function validateExpense(f, file) {
  const errors = {};
  if (f.title.trim().length < 3) errors.title = 'Title must be at least 3 characters';
  const amount = Number(f.amount);
  if (!Number.isFinite(amount) || amount <= 0) errors.amount = 'Enter an amount greater than 0';
  if (!f.spentOn) errors.spentOn = 'Pick the date';
  if (file && file.size > MAX_BYTES) errors.file = 'Bill must be 5 MB or smaller';
  return errors;
}

export default function ExpensesPage({ readOnly = false }) {
  const [form, setForm] = useState(blank);
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const query = useGetPage(['expenses'], '/expenses', { limit: 50 });
  const add = useMutate((fields) => post('/expenses', toFormData(fields)), {
    invalidate: [['expenses'], ['report']],
    onSuccess: () => {
      setForm(blank);
      setFile(null);
    },
    onError: (e) => setApiError(errorMessage(e)),
  });
  const remove = useMutate((id) => del(`/expenses/${id}`), {
    invalidate: [['expenses'], ['report']],
  });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const found = validateExpense(form, file);
    setErrors(found);
    if (Object.keys(found).length) return;
    setApiError('');
    add.mutate({
      title: form.title.trim(),
      category: form.category,
      amount: form.amount,
      spentOn: new Date(form.spentOn).toISOString(),
      notes: form.notes.trim(),
      bill: file,
    });
  };

  return (
    <>
      <PageHeader title="Expenses" subtitle="Every rupee spent, with the bill attached." />
      {!readOnly && (
        <Card className="mb-6">
          <form onSubmit={submit} noValidate className="space-y-4">
            <FormError error={apiError} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="What was it for?"
                value={form.title}
                error={errors.title}
                onChange={set('title')}
              />
              <Select label="Category" value={form.category} onChange={set('category')}>
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {labelize(c)}
                  </option>
                ))}
              </Select>
              <Field
                label="Amount (₹)"
                type="number"
                min={1}
                value={form.amount}
                error={errors.amount}
                onChange={set('amount')}
              />
              <Field
                label="Date"
                type="date"
                value={form.spentOn}
                error={errors.spentOn}
                onChange={set('spentOn')}
              />
              <Field
                label="Bill (JPG, PNG, PDF - optional)"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                error={errors.file}
                onChange={(e) => setFile(e.target.files[0] || null)}
              />
              <Field label="Notes (optional)" value={form.notes} onChange={set('notes')} />
            </div>
            <Button type="submit" loading={add.isPending}>
              Record expense
            </Button>
          </form>
        </Card>
      )}
      <Async query={query} empty={<EmptyState title="No expenses recorded" />}>
        {({ items }) => (
          <div className="space-y-3">
            {items.map((x) => (
              <Card key={x._id} className="!p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-bold">{x.title}</p>
                    <p className="text-sm text-ink-500">
                      {labelize(x.category)} · {formatDate(x.spentOn)}
                      {x.notes ? ` · ${x.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-display text-lg font-bold">{formatINR(x.amount)}</span>
                    {!readOnly && (
                      <Button
                        variant="ghost"
                        aria-label={`Delete ${x.title}`}
                        onClick={() => remove.mutate(x._id)}
                      >
                        Delete
                      </Button>
                    )}
                  </div>
                </div>
                {x.billKey && (
                  <div className="mt-2">
                    <SecureFile fileKey={x.billKey} alt={`Bill for ${x.title}`} />
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
