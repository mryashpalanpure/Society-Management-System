import { useState } from 'react';
import { patch, errorMessage } from '../../lib/api';
import { useGet, useMutate } from '../../hooks/useApi';
import { formatDate } from '../../lib/format';
import {
  Async,
  Button,
  Card,
  EmptyState,
  Field,
  FormError,
  PageHeader,
  StatusBadge,
} from '../../components/ui';

const FILTERS = ['PENDING', 'APPROVED', 'REJECTED'];

function SocietyRow({ society }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const review = useMutate((body) => patch(`/admin/societies/${society._id}/status`, body), {
    invalidate: [['admin-societies']],
    onError: (e) => setError(errorMessage(e)),
  });
  const reject = () => {
    if (!reason.trim()) return setError('Give a reason for rejecting');
    return review.mutate({ status: 'REJECTED', reason: reason.trim() });
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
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
        <StatusBadge status={society.status} />
      </div>
      {society.status === 'PENDING' && (
        <div className="mt-4 space-y-3">
          <FormError error={error} />
          {rejecting && (
            <Field
              label="Reason for rejection"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          )}
          <div className="flex gap-2">
            <Button
              loading={review.isPending}
              onClick={() => review.mutate({ status: 'APPROVED' })}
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
      {society.rejectionReason && (
        <p className="mt-3 text-sm text-red-700">Reason: {society.rejectionReason}</p>
      )}
    </Card>
  );
}

export default function SocietiesPage() {
  const [status, setStatus] = useState('PENDING');
  const query = useGet(['admin-societies'], '/admin/societies', { status });
  return (
    <>
      <PageHeader title="Societies" subtitle="Approve societies before they go live." />
      <div className="mb-5 flex gap-2" role="tablist" aria-label="Status filter">
        {FILTERS.map((f) => (
          <Button
            key={f}
            role="tab"
            aria-selected={status === f}
            variant={status === f ? 'primary' : 'secondary'}
            onClick={() => setStatus(f)}
          >
            {f[0] + f.slice(1).toLowerCase()}
          </Button>
        ))}
      </div>
      <Async query={query} empty={<EmptyState title={`No ${status.toLowerCase()} societies`} />}>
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
