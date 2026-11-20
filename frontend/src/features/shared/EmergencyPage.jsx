import { useState } from 'react';
import { del, errorMessage, post } from '../../lib/api';
import { useAuth } from '../../context/AuthContext';
import { useGet, useMutate } from '../../hooks/useApi';
import { labelize } from '../../lib/format';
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
  'MEDICAL',
  'FIRE',
  'POLICE',
  'PLUMBER',
  'ELECTRICIAN',
  'LIFT',
  'OTHER',
];
const PHONE = /^(?:[6-9]\d{9}|\d{3,5})$/;

function AddNumber() {
  const [form, setForm] = useState({ title: '', category: 'OTHER', phone: '', buildingId: '' });
  const [error, setError] = useState('');
  const buildings = useGet(['buildings'], '/buildings');
  const add = useMutate((body) => post('/emergency', body), {
    invalidate: [['emergency']],
    onSuccess: () => setForm({ title: '', category: 'OTHER', phone: '', buildingId: '' }),
    onError: (e) => setError(errorMessage(e)),
  });
  const submit = (e) => {
    e.preventDefault();
    if (form.title.trim().length < 2) return setError('Enter a name, e.g. "Main gate security"');
    if (!PHONE.test(form.phone))
      return setError('Enter a 10-digit mobile or a short number like 108');
    setError('');
    return add.mutate({
      title: form.title.trim(),
      category: form.category,
      phone: form.phone,
      ...(form.buildingId ? { buildingId: form.buildingId } : {}),
    });
  };
  return (
    <Card className="mb-6">
      <form onSubmit={submit} noValidate className="space-y-4">
        <h2 className="text-lg font-bold">Add an emergency number</h2>
        <FormError error={error} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field
            label="Name"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
          />
          <Select
            label="Category"
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {labelize(c)}
              </option>
            ))}
          </Select>
          <Field
            label="Phone"
            inputMode="numeric"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, '') })}
          />
          <Select
            label="For"
            value={form.buildingId}
            onChange={(e) => setForm({ ...form, buildingId: e.target.value })}
          >
            <option value="">Whole society</option>
            {(buildings.data || []).map((b) => (
              <option key={b._id} value={b._id}>
                Building {b.name}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" loading={add.isPending}>
          Add number
        </Button>
      </form>
    </Card>
  );
}

export default function EmergencyPage() {
  const { role } = useAuth();
  const query = useGet(['emergency'], '/emergency');
  const remove = useMutate((id) => del(`/emergency/${id}`), { invalidate: [['emergency']] });
  return (
    <>
      <PageHeader title="Emergency numbers" subtitle="Tap a number to call straight away." />
      {role === 'SECRETARY' && <AddNumber />}
      <Async query={query} empty={<EmptyState title="No emergency numbers yet" />}>
        {(list) => (
          <div className="grid gap-4 sm:grid-cols-2">
            {list.map((e) => (
              <Card key={e._id} className="!p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-marigold-600">
                  {labelize(e.category)}
                  {e.buildingId?.name ? ` · Building ${e.buildingId.name}` : ' · Whole society'}
                </p>
                <div className="mt-1 flex items-center justify-between gap-3">
                  <p className="font-bold">{e.title}</p>
                  <a
                    href={`tel:${e.phone}`}
                    aria-label={`Call ${e.title}`}
                    className="rounded-xl bg-brand-700 px-4 py-2 font-display font-bold text-white hover:bg-brand-800"
                  >
                    📞 {e.phone}
                  </a>
                </div>
                {role === 'SECRETARY' && (
                  <Button
                    variant="ghost"
                    className="mt-2"
                    aria-label={`Remove ${e.title}`}
                    onClick={() => remove.mutate(e._id)}
                  >
                    Remove
                  </Button>
                )}
              </Card>
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
