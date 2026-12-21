import { useGet } from '../../hooks/useApi';
import { formatDate } from '../../lib/format';
import { Async, Card, EmptyState, PageHeader } from '../../components/ui';

function SocietyRow({ society }) {
  return (
    <Card>
      <div>
        <h3 className="text-lg font-bold">{society.name}</h3>
        <p className="text-sm text-ink-500">
          {society.address}, {society.city}
        </p>
        <p className="mt-2 text-sm">
          Secretary: <strong>{society.secretary.name}</strong> · {society.secretary.email} ·{' '}
          {society.secretary.mobile}
        </p>
        <p className="text-xs text-ink-500">Registered {formatDate(society.createdAt)}</p>
      </div>
    </Card>
  );
}

export default function SocietiesPage() {
  const query = useGet(['admin-societies'], '/admin/societies');
  return (
    <>
      <PageHeader title="Societies" subtitle="All registered societies." />
      <Async query={query} empty={<EmptyState title="No registered societies yet" />}>
        {(list) => (
          <div className="space-y-4">
            {list.map((s) => (
              <SocietyRow key={s._id} society={s} />
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
