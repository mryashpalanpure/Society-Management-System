import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useGet, useGetPage } from '../../hooks/useApi';
import { currentMonth, formatDate, formatINR } from '../../lib/format';
import { Async, Card, EmptyState, PageHeader, Stat } from '../../components/ui';

export function ProgressBar({ paid, total }) {
  const pct = total ? Math.round((paid / total) * 100) : 0;
  return (
    <div>
      <div
        className="h-2 overflow-hidden rounded-full bg-ink-100"
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-brand-600" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1 text-xs text-ink-500">
        {paid} of {total} flats paid ({pct}%)
      </p>
    </div>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const pending = useGetPage(['members'], '/members', { status: 'PENDING', limit: 1 });
  const collections = useGet(['collections'], '/collections');
  const defaulters = useGet(['defaulters'], '/collections/defaulters');
  const report = useGet(['report'], '/reports/monthly', { month: currentMonth() });

  const awaiting = (collections.data || []).reduce(
    (sum, c) => sum + (c.stats?.byStatus?.SUBMITTED || 0),
    0,
  );

  return (
    <>
      <PageHeader
        title={`Namaste, ${user?.name?.split(' ')[0] || ''}`}
        subtitle="Here is where your society stands today."
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Link to="/members" aria-label="Pending residents">
          <Stat
            label="Residents awaiting approval"
            value={pending.data?.meta?.total ?? '–'}
            tone="text-marigold-600"
          />
        </Link>
        <Stat
          label="Payments to verify"
          value={collections.isSuccess ? awaiting : '–'}
          tone="text-sky-700"
        />
        <Link to="/defaulters" aria-label="Defaulters">
          <Stat
            label="Flats with dues"
            value={defaulters.data ? defaulters.data.length : '–'}
            tone="text-red-600"
          />
        </Link>
        <Link to="/report" aria-label="Monthly report">
          <Stat
            label="Balance this month"
            value={report.data ? formatINR(report.data.closingBalance) : '–'}
            tone="text-brand-700"
            hint={report.data ? `Net ${formatINR(report.data.net)}` : undefined}
          />
        </Link>
      </div>

      <h2 className="mb-3 mt-10 text-xl font-bold">Collections</h2>
      <Async
        query={collections}
        empty={
          <EmptyState
            title="No collections yet"
            hint="Create a maintenance or festival collection to start."
            action={
              <Link className="font-semibold text-brand-700 underline" to="/collections">
                Create one
              </Link>
            }
          />
        }
      >
        {(list) => (
          <div className="grid gap-4 md:grid-cols-2">
            {list.slice(0, 4).map((c) => (
              <Link key={c._id} to={`/collections/${c._id}`}>
                <Card className="transition hover:border-brand-200">
                  <div className="flex justify-between gap-2">
                    <h3 className="font-bold">{c.title}</h3>
                    <span className="font-display font-bold">{formatINR(c.amount)}</span>
                  </div>
                  <p className="mb-3 text-sm text-ink-500">Due {formatDate(c.dueDate)}</p>
                  <ProgressBar paid={c.stats?.byStatus?.PAID || 0} total={c.stats?.total || 0} />
                </Card>
              </Link>
            ))}
          </div>
        )}
      </Async>
    </>
  );
}
