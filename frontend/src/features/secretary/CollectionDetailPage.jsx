import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { downloadFile, errorMessage, patch } from '../../lib/api';
import { useGet, useMutate } from '../../hooks/useApi';
import { formatDate, formatDateTime, formatINR, labelize } from '../../lib/format';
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

const STATUSES = ['PENDING', 'SUBMITTED', 'PAID', 'REJECTED', 'OVERDUE'];

/** Verification panel for one SUBMITTED payment: proof, UTR, approve / reject with reason. */
export function VerifyPanel({ payment }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const verify = useMutate((body) => patch(`/payments/${payment._id}/verify`, body), {
    invalidate: [['collection-payments'], ['collections']],
    onError: (e) => setError(errorMessage(e)),
  });
  const reject = () =>
    reason.trim().length >= 3
      ? verify.mutate({ decision: 'REJECTED', reason: reason.trim() })
      : setError('Give a short reason (3+ characters)');

  return (
    <div className="mt-3 grid gap-4 rounded-xl bg-ink-50 p-4 sm:grid-cols-[1fr_auto]">
      <div className="space-y-1 text-sm">
        <p>
          <span className="font-semibold">UTR:</span> {payment.utr}
        </p>
        <p>
          <span className="font-semibold">Method:</span> {labelize(payment.method)} · Submitted{' '}
          {formatDateTime(payment.submittedAt)}
        </p>
        <SecureFile
          fileKey={payment.screenshotKey}
          alt={`Payment proof for flat ${payment.flat}`}
        />
      </div>
      <div className="min-w-[220px] space-y-3">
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
            loading={verify.isPending}
            onClick={() => verify.mutate({ decision: 'APPROVED' })}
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
    </div>
  );
}

export default function CollectionDetailPage() {
  const { id } = useParams();
  const [status, setStatus] = useState('');
  const [openId, setOpenId] = useState(null);
  const [exportError, setExportError] = useState('');
  const collection = useGet(['collection', id], `/collections/${id}`);
  const payments = useGet(
    ['collection-payments', id],
    `/collections/${id}/payments`,
    status ? { status } : undefined,
  );

  const exportCsv = () =>
    downloadFile(`/collections/${id}/export`, 'collection.csv').catch((e) =>
      setExportError(errorMessage(e)),
    );

  return (
    <Async query={collection}>
      {(c) => (
        <>
          <PageHeader
            title={c.title}
            subtitle={`${labelize(c.type)} · ${formatINR(c.amount)} per flat · due ${formatDate(c.dueDate)}`}
            actions={
              <>
                <Link to="/collections">
                  <Button variant="secondary">All collections</Button>
                </Link>
                <Button variant="accent" onClick={exportCsv}>
                  Export CSV
                </Button>
              </>
            }
          />
          <FormError error={exportError} />
          <div className="mb-5 flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <span key={s} className="rounded-full bg-white px-3 py-1 text-sm ring-1 ring-ink-200">
                {labelize(s)}: <strong>{c.stats?.byStatus?.[s] ?? 0}</strong>
              </span>
            ))}
          </div>
          <div className="mb-4 max-w-xs">
            <Select
              label="Filter by status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">All</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {labelize(s)}
                </option>
              ))}
            </Select>
          </div>
          <Async query={payments} empty={<EmptyState title="No payments match this filter" />}>
            {(rows) => (
              <div className="space-y-3">
                {rows.map((p) => (
                  <Card key={p._id} className="!p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold">
                          {p.building}-{p.flat}{' '}
                          <span className="font-normal text-ink-500">
                            {p.resident ? `· ${p.resident}` : '· no resident yet'}
                          </span>
                        </p>
                        {p.rejectionReason && (
                          <p className="text-sm text-red-700">Rejected: {p.rejectionReason}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="font-semibold">{formatINR(p.amount)}</span>
                        <StatusBadge status={p.status} />
                        {p.status === 'SUBMITTED' && (
                          <Button
                            variant="secondary"
                            aria-expanded={openId === p._id}
                            onClick={() => setOpenId(openId === p._id ? null : p._id)}
                          >
                            Review
                          </Button>
                        )}
                      </div>
                    </div>
                    {openId === p._id && <VerifyPanel payment={p} />}
                  </Card>
                ))}
              </div>
            )}
          </Async>
        </>
      )}
    </Async>
  );
}
