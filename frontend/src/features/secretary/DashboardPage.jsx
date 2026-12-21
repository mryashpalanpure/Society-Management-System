import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useGet, useGetPage } from '../../hooks/useApi';
import { currentMonth, formatDate, formatINR, labelize } from '../../lib/format';
import {
  AlertTriangleIcon,
  CalendarIcon,
  MegaphoneIcon,
  MessageSquareIcon,
  UsersIcon,
  WalletIcon,
} from '../../components/Icons';
import { Async, Badge, Card, EmptyState, PageHeader, Stat, StatusBadge } from '../../components/ui';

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
        <div
          className="h-full rounded-full bg-brand-600 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-ink-500">
        {paid} of {total} flats paid ({pct}%)
      </p>
    </div>
  );
}

function MonthlyCashflowChart({ income = 0, expenses = 0 }) {
  const max = Math.max(income, expenses, 1);
  const incPct = Math.round((income / max) * 100);
  const expPct = Math.round((expenses / max) * 100);
  return (
    <Card className="flex flex-col justify-between">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold sm:text-lg">Monthly cashflow</h2>
          <p className="text-xs text-ink-500">Income vs expenses ({currentMonth()})</p>
        </div>
        <Link className="text-xs font-semibold text-brand-700 hover:underline" to="/report">
          Full report
        </Link>
      </div>
      <div className="space-y-4">
        <div>
          <div className="mb-1.5 flex items-center justify-between text-sm">
            <span className="font-semibold text-ink-700">Income</span>
            <span className="font-display font-bold tabular-nums text-emerald-700">
              {formatINR(income)}
            </span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-ink-100">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-500"
              style={{ width: `${incPct}%` }}
            />
          </div>
        </div>
        <div>
          <div className="mb-1.5 flex items-center justify-between text-sm">
            <span className="font-semibold text-ink-700">Expenses</span>
            <span className="font-display font-bold tabular-nums text-red-600">
              {formatINR(expenses)}
            </span>
          </div>
          <div className="h-3 overflow-hidden rounded-full bg-ink-100">
            <div
              className="h-full rounded-full bg-red-500 transition-all duration-500"
              style={{ width: `${expPct}%` }}
            />
          </div>
        </div>
      </div>
    </Card>
  );
}

export default function DashboardPage() {
  const { user } = useAuth();
  const residents = useGetPage(['members'], '/members', { status: 'ACTIVE', limit: 1 });
  const residentContacts = useGetPage(['members', 'emergency-contacts'], '/members', {
    status: 'ACTIVE',
    limit: 6,
  });
  const collections = useGet(['collections'], '/collections');
  const defaulters = useGet(['defaulters'], '/collections/defaulters');
  const report = useGet(['report'], '/reports/monthly', { month: currentMonth() });
  const complaints = useGet(['complaints'], '/complaints');
  const announcements = useGetPage(['announcements', 'dashboard'], '/announcements', { limit: 4 });

  const paidCount = (collections.data || []).reduce(
    (sum, c) => sum + (c.stats?.byStatus?.PAID || 0),
    0,
  );
  const complaintList = Array.isArray(complaints.data) ? complaints.data : [];
  const pendingComplaints = complaintList.filter(
    (c) => c.status === 'OPEN' || c.status === 'IN_PROGRESS',
  ).length;
  const noticeItems = Array.isArray(announcements.data?.items) ? announcements.data.items : [];
  const upcomingEvents = noticeItems.filter((a) => a.kind === 'EVENT');

  return (
    <>
      <PageHeader
        title={`Namaste, ${user?.name?.split(' ')[0] || ''}`}
        subtitle="Here is where your society stands today."
        actions={
          <Link
            to="/collections"
            className="inline-flex min-h-[42px] items-center justify-center rounded-xl bg-brand-700 px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-brand-800"
          >
            New collection
          </Link>
        }
      />

      {/* KPI summary grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link to="/members" aria-label="Registered residents" className="block">
          <Stat
            label="Registered residents"
            value={residents.data?.meta?.total ?? '–'}
            tone="text-marigold-600"
            icon={<UsersIcon className="h-5 w-5" />}
          />
        </Link>
        <Stat
          label="Payments received"
          value={collections.isSuccess ? paidCount : '–'}
          tone="text-sky-700"
          hint={
            complaints.isSuccess
              ? `${complaintList.length} complaint(s) · ${pendingComplaints} pending`
              : undefined
          }
          icon={<WalletIcon className="h-5 w-5" />}
        />
        <Link to="/defaulters" aria-label="Defaulters" className="block">
          <Stat
            label="Flats with dues"
            value={defaulters.data ? defaulters.data.length : '–'}
            tone="text-red-600"
            icon={<AlertTriangleIcon className="h-5 w-5" />}
          />
        </Link>
        <Link to="/report" aria-label="Monthly report" className="block">
          <Stat
            label="Balance this month"
            value={report.data ? formatINR(report.data.closingBalance) : '–'}
            tone="text-brand-700"
            hint={report.data ? `Net ${formatINR(report.data.net)}` : undefined}
            icon={<MessageSquareIcon className="h-5 w-5" />}
          />
        </Link>
      </div>

      {/* Collections + Cashflow visual */}
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section>
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold sm:text-xl">Collections</h2>
            <Link className="text-sm font-semibold text-brand-700 hover:underline" to="/collections">
              View all
            </Link>
          </div>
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
              <div className="grid gap-4 sm:grid-cols-2">
                {list.slice(0, 4).map((c) => (
                  <Link key={c._id} to={`/collections/${c._id}`} className="block">
                    <Card className="h-full transition hover:border-brand-200 hover:shadow-card-hover">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-bold text-ink-900">{c.title}</h3>
                        <span className="shrink-0 font-display font-bold tabular-nums text-brand-700">
                          {formatINR(c.amount)}
                        </span>
                      </div>
                      <p className="mb-3 mt-1 text-xs text-ink-500">
                        Due {formatDate(c.dueDate)}
                      </p>
                      <ProgressBar
                        paid={c.stats?.byStatus?.PAID || 0}
                        total={c.stats?.total || 0}
                      />
                    </Card>
                  </Link>
                ))}
              </div>
            )}
          </Async>
        </section>

        <MonthlyCashflowChart
          income={report.data?.income?.total || 0}
          expenses={report.data?.expenses?.total || 0}
        />
      </div>

      {/* Recent notices + Upcoming events */}
      {(noticeItems.length > 0 || upcomingEvents.length > 0) && (
        <section className="mt-8">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h2 className="text-lg font-bold sm:text-xl">Recent notices & events</h2>
            <Link
              className="text-sm font-semibold text-brand-700 hover:underline"
              to="/announcements"
            >
              Notice board
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {noticeItems.slice(0, 4).map((n) => (
              <Link key={n._id} to="/announcements" className="block">
                <Card className="h-full transition hover:border-brand-200 hover:shadow-card-hover">
                  <div className="flex items-center gap-2">
                    <Badge tone={n.kind === 'EVENT' ? 'amber' : 'blue'}>
                      {n.kind === 'EVENT' ? 'Event' : 'Notice'}
                    </Badge>
                    {n.eventDate && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-marigold-600">
                        <CalendarIcon className="h-3.5 w-3.5" />
                        {formatDate(n.eventDate)}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 font-bold text-ink-900">{n.title}</h3>
                  <p className="mt-1 line-clamp-2 text-sm text-ink-500">{n.body}</p>
                </Card>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Recent complaints */}
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold sm:text-xl">Recent complaints</h2>
          <Link className="text-sm font-semibold text-brand-700 hover:underline" to="/complaints">
            View all
          </Link>
        </div>
        <Async
          query={complaints}
          empty={
            <EmptyState
              title="No complaints yet"
              hint="Complaints raised by flat owners will appear here."
            />
          }
        >
          {(list) => (
            <div className="grid gap-4 md:grid-cols-2">
              {list.slice(0, 4).map((k) => (
                <Link key={k._id} to="/complaints" className="block">
                  <Card className="h-full transition hover:border-brand-200 hover:shadow-card-hover">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate font-bold text-ink-900">{k.title}</h3>
                        <p className="mt-0.5 text-sm text-ink-500">
                          {labelize(k.category)} · {k.userId?.name || k.userName}
                          {k.buildingId?.name ? ` (${k.buildingId.name})` : ''}
                        </p>
                      </div>
                      <StatusBadge status={k.status} />
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </Async>
      </section>

      {/* Resident emergency contacts */}
      <section className="mt-8">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-bold sm:text-xl">Resident emergency contacts</h2>
          <Link className="text-sm font-semibold text-brand-700 hover:underline" to="/emergency">
            View all
          </Link>
        </div>
        <Async
          query={residentContacts}
          empty={
            <EmptyState
              title="No emergency contacts yet"
              hint="Emergency contacts submitted by residents will appear here."
            />
          }
        >
          {({ items }) => {
            const withContact = items.filter((m) => m.emergencyContact?.mobile);
            if (!withContact.length) {
              return (
                <EmptyState
                  title="No emergency contacts yet"
                  hint="Emergency contacts submitted by residents will appear here."
                />
              );
            }
            return (
              <div className="grid gap-4 md:grid-cols-2">
                {withContact.slice(0, 4).map((m) => (
                  <Card key={m._id} className="!p-4">
                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                      {m.name} · {m.building}-{m.flat}
                    </p>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-ink-900">
                        {m.emergencyContact.name}{' '}
                        <span className="font-normal text-ink-500">
                          ({m.emergencyContact.relation})
                        </span>
                      </p>
                      <a
                        className="rounded-lg bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700 transition hover:bg-brand-100"
                        href={`tel:${m.emergencyContact.mobile}`}
                      >
                        {m.emergencyContact.mobile}
                      </a>
                    </div>
                  </Card>
                ))}
              </div>
            );
          }}
        </Async>
      </section>
    </>
  );
}
