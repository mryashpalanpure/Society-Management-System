import { useState } from 'react';
import { patch, errorMessage } from '../../lib/api';
import { useGetPage, useMutate } from '../../hooks/useApi';
import {
  Async,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  FormError,
  PageHeader,
  StatusBadge,
} from '../../components/ui';

const TABS = ['PENDING', 'ACTIVE', 'REJECTED'];

export function MemberCard({ member, showActions }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const review = useMutate((body) => patch(`/members/${member._id}/review`, body), {
    invalidate: [['members']],
    onError: (e) => setError(errorMessage(e)),
  });
  const reject = () =>
    reason.trim()
      ? review.mutate({ decision: 'REJECT', reason: reason.trim() })
      : setError('Give a reason for rejecting');

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-lg font-bold">{member.name}</h3>
          <p className="text-sm text-ink-500">
            {member.building}-{member.flat} · {member.email}
          </p>
        </div>
        <div className="flex gap-2">
          {member.mobileVerified && <Badge tone="green">Mobile verified</Badge>}
          <StatusBadge status={member.status} />
        </div>
      </div>
      <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="font-semibold text-ink-500">Mobile</dt>
          <dd>
            <a className="text-brand-700 underline" href={`tel:${member.mobile}`}>
              {member.mobile}
            </a>
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-ink-500">Family ({member.family?.headName})</dt>
          <dd>
            {member.family?.members?.length
              ? member.family.members.map((m) => `${m.name} (${m.age}, ${m.relation})`).join(', ')
              : 'No other members'}
          </dd>
        </div>
        <div>
          <dt className="font-semibold text-ink-500">Emergency contact</dt>
          <dd>
            {member.emergencyContact?.name} ({member.emergencyContact?.relation}) -{' '}
            <a className="text-brand-700 underline" href={`tel:${member.emergencyContact?.mobile}`}>
              {member.emergencyContact?.mobile}
            </a>
          </dd>
        </div>
      </dl>
      {member.rejectionReason && (
        <p className="mt-3 text-sm text-red-700">Rejected: {member.rejectionReason}</p>
      )}
      {showActions && (
        <div className="mt-4 space-y-3">
          <FormError error={error} />
          {rejecting && (
            <Field
              label="Reason for rejecting"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
          <div className="flex gap-2">
            <Button
              loading={review.isPending}
              onClick={() => review.mutate({ decision: 'APPROVE' })}
            >
              Approve
            </Button>
            {rejecting ? (
              <Button variant="danger" onClick={reject}>
                Confirm reject
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => setRejecting(true)}>
                Reject
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

export default function MembersPage() {
  const [status, setStatus] = useState('PENDING');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const query = useGetPage(['members'], '/members', { status, q: q || undefined, page, limit: 10 });

  return (
    <>
      <PageHeader title="Residents" subtitle="Approve new registrations and browse every family." />
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div role="tablist" aria-label="Status filter" className="flex gap-2">
          {TABS.map((t) => (
            <Button
              key={t}
              role="tab"
              aria-selected={status === t}
              variant={status === t ? 'primary' : 'secondary'}
              onClick={() => {
                setStatus(t);
                setPage(1);
              }}
            >
              {t[0] + t.slice(1).toLowerCase()}
            </Button>
          ))}
        </div>
        <div className="min-w-[220px] flex-1 sm:max-w-xs">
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
      </div>
      <Async
        query={query}
        empty={
          <EmptyState
            title={`No ${status.toLowerCase()} residents`}
            hint="Nothing to show for this filter."
          />
        }
      >
        {({ items, meta }) => (
          <>
            <div className="space-y-4">
              {items.map((m) => (
                <MemberCard key={m._id} member={m} showActions={m.status === 'PENDING'} />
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
