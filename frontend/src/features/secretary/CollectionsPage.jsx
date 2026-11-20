import { useState } from 'react';
import { Link } from 'react-router-dom';
import { post, errorMessage } from '../../lib/api';
import { useGet, useMutate } from '../../hooks/useApi';
import { formatDate, formatINR, labelize } from '../../lib/format';
import BuildingPicker from '../../components/BuildingPicker';
import {
  Async,
  Button,
  Card,
  EmptyState,
  Field,
  FormError,
  PageHeader,
  Select,
  Textarea,
} from '../../components/ui';
import { ProgressBar } from './DashboardPage';

const TYPES = ['MAINTENANCE', 'FESTIVAL', 'REPAIR_FUND', 'CUSTOM'];
const blank = {
  title: '',
  type: 'MAINTENANCE',
  amount: '',
  dueDate: '',
  description: '',
  buildingIds: [],
};

export function validateCollection(f) {
  const errors = {};
  if (f.title.trim().length < 3) errors.title = 'Title must be at least 3 characters';
  const amount = Number(f.amount);
  if (!Number.isFinite(amount) || amount <= 0) errors.amount = 'Enter an amount greater than 0';
  if (!f.dueDate) errors.dueDate = 'Pick a due date';
  return errors;
}

function CreateCollection({ onDone }) {
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState('');
  const create = useMutate((body) => post('/collections', body), {
    invalidate: [['collections']],
    onSuccess: () => {
      setForm(blank);
      onDone();
    },
    onError: (e) => setApiError(errorMessage(e)),
  });
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const found = validateCollection(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    setApiError('');
    create.mutate({
      title: form.title.trim(),
      type: form.type,
      amount: Number(form.amount),
      dueDate: new Date(form.dueDate).toISOString(),
      ...(form.description.trim() ? { description: form.description.trim() } : {}),
      ...(form.buildingIds.length ? { buildingIds: form.buildingIds } : {}),
    });
  };

  return (
    <Card className="mb-6">
      <form onSubmit={submit} noValidate className="space-y-4">
        <h2 className="text-lg font-bold">New collection</h2>
        <FormError error={apiError} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Title"
            placeholder="Ganesh Utsav chanda"
            value={form.title}
            error={errors.title}
            onChange={set('title')}
          />
          <Select label="Type" value={form.type} onChange={set('type')}>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {labelize(t)}
              </option>
            ))}
          </Select>
          <Field
            label="Amount per flat (₹)"
            type="number"
            min={1}
            value={form.amount}
            error={errors.amount}
            onChange={set('amount')}
          />
          <Field
            label="Due date"
            type="date"
            value={form.dueDate}
            error={errors.dueDate}
            onChange={set('dueDate')}
          />
        </div>
        <Textarea
          label="Description (optional)"
          value={form.description}
          onChange={set('description')}
        />
        <BuildingPicker
          value={form.buildingIds}
          onChange={(buildingIds) => setForm({ ...form, buildingIds })}
        />
        <Button type="submit" loading={create.isPending}>
          Create & notify residents
        </Button>
      </form>
    </Card>
  );
}

export default function CollectionsPage() {
  const [creating, setCreating] = useState(false);
  const query = useGet(['collections'], '/collections');
  return (
    <>
      <PageHeader
        title="Collections"
        subtitle="Maintenance, festival chanda, repair funds and more."
        actions={
          <Button onClick={() => setCreating(!creating)}>
            {creating ? 'Close' : 'New collection'}
          </Button>
        }
      />
      {creating && <CreateCollection onDone={() => setCreating(false)} />}
      <Async
        query={query}
        empty={
          <EmptyState
            title="No collections yet"
            hint="Create your first collection - every flat gets its own payment status."
          />
        }
      >
        {(list) => (
          <div className="grid gap-4 md:grid-cols-2">
            {list.map((c) => (
              <Link key={c._id} to={`/collections/${c._id}`}>
                <Card className="h-full transition hover:border-brand-200">
                  <p className="text-xs font-semibold uppercase tracking-wide text-marigold-600">
                    {labelize(c.type)}
                  </p>
                  <div className="flex justify-between gap-2">
                    <h3 className="text-lg font-bold">{c.title}</h3>
                    <span className="font-display font-bold">{formatINR(c.amount)}</span>
                  </div>
                  <p className="mb-3 text-sm text-ink-500">
                    Due {formatDate(c.dueDate)} · Collected{' '}
                    {formatINR(c.stats?.collectedAmount || 0)}
                  </p>
                  <ProgressBar paid={c.stats?.byStatus?.PAID || 0} total={c.stats?.total || 0} />
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
