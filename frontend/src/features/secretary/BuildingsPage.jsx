import { useState } from 'react';
import { post, errorMessage } from '../../lib/api';
import { useGet, useMutate } from '../../hooks/useApi';
import { Async, Button, Card, EmptyState, Field, FormError, PageHeader } from '../../components/ui';

function FlatsPanel({ building }) {
  const [form, setForm] = useState({ floors: '3', flatsPerFloor: '4' });
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const flats = useGet(['flats', building._id], `/buildings/${building._id}/flats`);
  const add = useMutate((body) => post(`/buildings/${building._id}/flats`, body), {
    invalidate: [['buildings'], ['flats', building._id]],
    onSuccess: (r) => {
      setError('');
      setInfo(`${r.added} flat(s) added, ${r.skipped} already existed.`);
    },
    onError: (e) => setError(errorMessage(e)),
  });

  return (
    <div className="mt-4 space-y-4 border-t border-ink-100 pt-4">
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          add.mutate({ floors: Number(form.floors), flatsPerFloor: Number(form.flatsPerFloor) });
        }}
      >
        <Field
          label={`Floors in ${building.name}`}
          type="number"
          min={1}
          max={60}
          value={form.floors}
          onChange={(e) => setForm({ ...form, floors: e.target.value })}
        />
        <Field
          label="Flats per floor"
          type="number"
          min={1}
          max={20}
          value={form.flatsPerFloor}
          onChange={(e) => setForm({ ...form, flatsPerFloor: e.target.value })}
        />
        <Button type="submit" loading={add.isPending}>
          Generate flats
        </Button>
      </form>
      <FormError error={error} />
      {info && (
        <p role="status" className="text-sm text-emerald-700">
          {info}
        </p>
      )}
      <Async query={flats} empty={<p className="text-sm text-ink-500">No flats yet.</p>}>
        {(list) => (
          <div className="flex flex-wrap gap-2">
            {list.map((f) => (
              <span
                key={f._id}
                title={f.occupied ? 'Occupied' : 'Vacant'}
                className={`rounded-lg px-2.5 py-1 text-sm font-semibold ring-1 ring-inset ${f.occupied ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-white text-ink-500 ring-ink-200'}`}
              >
                {f.number}
              </span>
            ))}
          </div>
        )}
      </Async>
    </div>
  );
}

export default function BuildingsPage() {
  const [form, setForm] = useState({ name: '', floors: '' });
  const [error, setError] = useState('');
  const [openId, setOpenId] = useState(null);
  const query = useGet(['buildings'], '/buildings');
  const create = useMutate((body) => post('/buildings', body), {
    invalidate: [['buildings']],
    onSuccess: () => {
      setForm({ name: '', floors: '' });
      setError('');
    },
    onError: (e) => setError(errorMessage(e)),
  });

  const submit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return setError('Building name is required');
    return create.mutate({
      name: form.name.trim(),
      ...(form.floors ? { floors: Number(form.floors) } : {}),
    });
  };

  return (
    <>
      <PageHeader
        title="Buildings & flats"
        subtitle="Residents pick their building and flat from this list when they register."
      />
      <Card className="mb-6">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-3" noValidate>
          <Field
            label="Building name"
            placeholder="A1"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <Field
            label="Floors (optional)"
            type="number"
            min={1}
            value={form.floors}
            onChange={(e) => setForm({ ...form, floors: e.target.value })}
          />
          <Button type="submit" loading={create.isPending}>
            Add building
          </Button>
        </form>
        <div className="mt-3">
          <FormError error={error} />
        </div>
      </Card>
      <Async
        query={query}
        empty={<EmptyState title="No buildings yet" hint="Add A1, A2… to get started." />}
      >
        {(list) => (
          <div className="space-y-4">
            {list.map((b) => (
              <Card key={b._id}>
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-lg font-bold">Building {b.name}</h3>
                    <p className="text-sm text-ink-500">{b.flatCount} flat(s)</p>
                  </div>
                  <Button
                    variant="secondary"
                    aria-expanded={openId === b._id}
                    onClick={() => setOpenId(openId === b._id ? null : b._id)}
                  >
                    {openId === b._id ? 'Hide flats' : 'Manage flats'}
                  </Button>
                </div>
                {openId === b._id && <FlatsPanel building={b} />}
              </Card>
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
