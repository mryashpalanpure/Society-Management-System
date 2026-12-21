import { useState } from 'react';
import { useGetPage } from '../../hooks/useApi';
import { formatDateTime, labelize } from '../../lib/format';
import { Async, Button, EmptyState, PageHeader } from '../../components/ui';

export default function AuditPage() {
  const [page, setPage] = useState(1);
  const query = useGetPage(['audit'], '/audit-logs', { page, limit: 20 });
  return (
    <>
      <PageHeader title="Audit log" subtitle="A permanent record of every secretary action." />
      <Async query={query} empty={<EmptyState title="Nothing logged yet" />}>
        {({ items, meta }) => (
          <>
            <div className="card overflow-x-auto !p-0">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="border-b border-ink-100 bg-ink-50 text-xs font-semibold uppercase tracking-wide text-ink-500">
                  <tr>
                    <th className="px-4 py-3.5">When</th>
                    <th className="px-4 py-3.5">Who</th>
                    <th className="px-4 py-3.5">Action</th>
                    <th className="px-4 py-3.5">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {items.map((l) => (
                    <tr key={l._id} className="transition hover:bg-ink-50/60">
                      <td className="whitespace-nowrap px-4 py-3 text-ink-500">
                        {formatDateTime(l.createdAt)}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink-900">{l.actorName}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-brand-100">
                          {labelize(l.action)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-ink-500">
                        {l.meta
                          ? Object.entries(l.meta)
                              .filter(([, v]) => v !== undefined)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(', ')
                          : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-500">
              <span>{meta.total} log entry(s)</span>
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
