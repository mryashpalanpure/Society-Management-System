import { useState } from 'react';
import { useGetPage } from '../../hooks/useApi';
import {
  Async,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PageHeader,
} from '../../components/ui';

export function MemberCard({ member }) {
  const initials = (member.name || 'R')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  return (
    <Card className="transition hover:border-brand-200 hover:shadow-card-hover">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-50 text-sm font-bold text-brand-700 ring-1 ring-brand-100"
          >
            {initials}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold sm:text-lg">{member.name}</h3>
            <p className="truncate text-sm text-ink-500">
              {member.building}-{member.flat}
              {member.username ? ` · @${member.username}` : ''} · {member.email}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="blue">
            {member.building}-{member.flat}
          </Badge>
          {member.mobileVerified && <Badge tone="green">Mobile verified</Badge>}
        </div>
      </div>
      <dl className="mt-4 grid gap-3 border-t border-ink-100 pt-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">Mobile</dt>
          <dd className="mt-0.5">
            <a className="font-medium text-brand-700 hover:underline" href={`tel:${member.mobile}`}>
              {member.mobile}
            </a>
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
            Family ({member.family?.headName})
          </dt>
          <dd className="mt-0.5 text-ink-700">
            {member.family?.members?.length
              ? member.family.members.map((m) => `${m.name} (${m.age}, ${m.relation})`).join(', ')
              : 'No other members'}
          </dd>
        </div>
        <div>
          <dt className="text-xs font-semibold uppercase tracking-wide text-ink-500">
            Emergency contact
          </dt>
          <dd className="mt-0.5 text-ink-700">
            {member.emergencyContact?.name} ({member.emergencyContact?.relation}) -{' '}
            <a
              className="font-medium text-brand-700 hover:underline"
              href={`tel:${member.emergencyContact?.mobile}`}
            >
              {member.emergencyContact?.mobile}
            </a>
          </dd>
        </div>
      </dl>
    </Card>
  );
}

export default function MembersPage() {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query = useGetPage(['members'], '/members', {
    status: 'ACTIVE',
    q: q || undefined,
    page,
    limit: 10,
  });

  return (
    <>
      <PageHeader title="Residents" subtitle="Browse all registered residents and their families." />
      <div className="mb-5 max-w-xs">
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
      <Async
        query={query}
        empty={
          <EmptyState
            title="No residents yet"
            hint="Registered flat owners will appear here automatically."
          />
        }
      >
        {({ items, meta }) => (
          <>
            <div className="space-y-4">
              {items.map((m) => (
                <MemberCard key={m._id} member={m} />
              ))}
            </div>
            <div className="mt-6 flex items-center justify-between text-sm text-ink-500">
              <span>{meta.total} resident(s)</span>
              <div className="flex items-center gap-2">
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
            </div>
          </>
        )}
      </Async>
    </>
  );
}
