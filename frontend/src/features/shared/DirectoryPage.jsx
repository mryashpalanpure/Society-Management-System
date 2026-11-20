import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useGetPage } from '../../hooks/useApi';
import { Async, Button, Card, EmptyState, Field, PageHeader } from '../../components/ui';
import { MemberCard } from '../secretary/MembersPage';

export default function DirectoryPage() {
  const { role, building } = useAuth();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const isSecretary = role === 'SECRETARY';
  const query = useGetPage(['members', 'directory'], '/members', {
    status: isSecretary ? 'ACTIVE' : undefined,
    q: isSecretary && q ? q : undefined,
    page,
    limit: 12,
  });

  return (
    <>
      <PageHeader
        title="Resident directory"
        subtitle={
          isSecretary
            ? 'Every family in the society, with emergency contacts.'
            : `Your neighbours in building ${building?.name || ''}.`
        }
      />
      {isSecretary && (
        <div className="mb-5 max-w-sm">
          <Field
            label="Search"
            placeholder="Name, email or mobile"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
          />
        </div>
      )}
      <Async query={query} empty={<EmptyState title="No residents found" />}>
        {({ items, meta }) => (
          <>
            <div className={isSecretary ? 'space-y-4' : 'grid gap-3 sm:grid-cols-2 lg:grid-cols-3'}>
              {items.map((m) =>
                isSecretary ? (
                  <MemberCard key={m._id} member={m} />
                ) : (
                  <Card key={m._id} className="!p-4">
                    <p className="font-bold">{m.name}</p>
                    <p className="text-sm text-ink-500">
                      {m.building}-{m.flat}
                    </p>
                  </Card>
                ),
              )}
            </div>
            {meta.totalPages > 1 && (
              <div className="mt-6 flex items-center justify-end gap-2 text-sm text-ink-500">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                <span>
                  Page {meta.page} of {meta.totalPages}
                </span>
                <Button
                  variant="secondary"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage(page + 1)}
                >
                  Next
                </Button>
              </div>
            )}
          </>
        )}
      </Async>
    </>
  );
}
