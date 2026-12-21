import { useGet } from '../../hooks/useApi';
import { formatDate, formatINR } from '../../lib/format';
import { Async, Card, EmptyState, PageHeader, StatusBadge } from '../../components/ui';

export default function DefaultersPage() {
  const query = useGet(['defaulters'], '/collections/defaulters');
  return (
    <>
      <PageHeader
        title="Defaulters"
        subtitle="Flats with dues past the deadline. Reminders also go out automatically every day."
      />
      <Async
        query={query}
        empty={
          <EmptyState title="Everyone is up to date 🎉" hint="No flat has an overdue payment." />
        }
      >
        {(rows) => (
          <div className="space-y-4">
            {rows.map((d) => (
              <Card key={d.flatId}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold">
                      {d.building}-{d.flat}
                    </h3>
                    <p className="text-sm text-ink-500">{d.resident || 'No active resident'}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-xl font-extrabold text-red-600">
                      {formatINR(d.totalDue)}
                    </p>
                    {d.mobile && (
                      <a
                        className="text-sm font-semibold text-brand-700 underline"
                        href={`tel:${d.mobile}`}
                      >
                        Call {d.mobile}
                      </a>
                    )}
                  </div>
                </div>
                <ul className="mt-3 divide-y divide-ink-100 text-sm">
                  {d.items.map((item) => (
                    <li
                      key={item.paymentId}
                      className="flex flex-col gap-1.5 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span className="text-ink-700">
                        {item.collection} · due {formatDate(item.dueDate)}
                      </span>
                      <span className="flex items-center gap-3">
                        <strong className="tabular-nums text-ink-900">
                          {formatINR(item.amount)}
                        </strong>
                        <StatusBadge status={item.status} />
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
