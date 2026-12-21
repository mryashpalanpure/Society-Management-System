import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { downloadFile, errorMessage } from '../../lib/api';
import { useGet } from '../../hooks/useApi';
import { formatDate, formatINR, labelize } from '../../lib/format';
import {
  Async,
  Button,
  Card,
  EmptyState,
  FormError,
  PageHeader,
  Select,
  StatusBadge,
} from '../../components/ui';

const STATUSES = ['PENDING', 'PAID', 'OVERDUE'];

export default function CollectionDetailPage() {
  const { id } = useParams();
  const [status, setStatus] = useState('');
  const [actionError, setActionError] = useState('');
  const collection = useGet(['collection', id], `/collections/${id}`);
  const payments = useGet(
    ['collection-payments', id],
    `/collections/${id}/payments`,
    status ? { status } : undefined,
  );

  const exportCsv = () =>
    downloadFile(`/collections/${id}/export`, 'collection.csv').catch((e) =>
      setActionError(errorMessage(e)),
    );
  const downloadReceipt = (payment) =>
    downloadFile(
      `/payments/${payment._id}/receipt`,
      `${payment.receiptNo || 'receipt'}.pdf`,
    ).catch((e) => setActionError(errorMessage(e)));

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
          <FormError error={actionError} />
          <div className="mb-5 flex flex-wrap gap-2">
            {STATUSES.map((s) => (
              <span
                key={s}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-sm shadow-sm ring-1 ring-ink-200"
              >
                <span className="text-ink-500">{labelize(s)}:</span>
                <strong className="tabular-nums text-ink-900">{c.stats?.byStatus?.[s] ?? 0}</strong>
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
                  <Card key={p._id} className="!p-4 transition hover:border-brand-200">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="font-bold text-ink-900">
                          {p.building}-{p.flat}{' '}
                          <span className="font-normal text-ink-500">
                            {p.resident ? `· ${p.resident}` : '· no resident yet'}
                          </span>
                        </p>
                        {p.utr && (
                          <p className="mt-0.5 break-all text-xs text-ink-500">
                            UTR {p.utr}
                            {p.receiptNo ? ` · Receipt ${p.receiptNo}` : ''}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 sm:justify-end">
                        <span className="font-display font-bold tabular-nums text-ink-900">
                          {formatINR(p.amount)}
                        </span>
                        <StatusBadge status={p.status} />
                        {p.status === 'PAID' && (
                          <Button variant="accent" onClick={() => downloadReceipt(p)}>
                            Download receipt
                          </Button>
                        )}
                      </div>
                    </div>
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
