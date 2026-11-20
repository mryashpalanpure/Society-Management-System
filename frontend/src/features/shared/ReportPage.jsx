import { useState } from 'react';
import { useGet } from '../../hooks/useApi';
import { currentMonth, formatINR, labelize } from '../../lib/format';
import { Async, Card, Field, PageHeader, Stat } from '../../components/ui';

export default function ReportPage() {
  const [month, setMonth] = useState(currentMonth());
  const query = useGet(['report'], '/reports/monthly', { month }, { enabled: Boolean(month) });
  return (
    <>
      <PageHeader
        title="Monthly report"
        subtitle="Where the society's money came from and where it went."
      />
      <div className="mb-6 max-w-xs">
        <Field
          label="Month"
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
        />
      </div>
      {!month ? (
        <p className="text-ink-500">Pick a month to see the report.</p>
      ) : (
        <Async query={query}>
          {(r) => (
            <>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <Stat label="Opening balance" value={formatINR(r.openingBalance)} />
                <Stat
                  label="Income"
                  value={formatINR(r.income.total)}
                  tone="text-emerald-700"
                  hint={`${r.income.payments} verified payment(s)`}
                />
                <Stat label="Expenses" value={formatINR(r.expenses.total)} tone="text-red-600" />
                <Stat
                  label="Closing balance"
                  value={formatINR(r.closingBalance)}
                  tone="text-brand-700"
                  hint={`Net ${formatINR(r.net)}`}
                />
              </div>
              <div className="mt-6 grid gap-4 lg:grid-cols-2">
                <Card>
                  <h2 className="mb-3 text-lg font-bold">Income by collection</h2>
                  {r.income.byCollection.length === 0 ? (
                    <p className="text-sm text-ink-500">No income this month.</p>
                  ) : (
                    <ul className="divide-y divide-ink-100 text-sm">
                      {r.income.byCollection.map((c) => (
                        <li key={c.collectionId} className="flex justify-between py-2">
                          <span>
                            {c.title} ({c.count})
                          </span>
                          <strong>{formatINR(c.total)}</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
                <Card>
                  <h2 className="mb-3 text-lg font-bold">Expenses by category</h2>
                  {r.expenses.byCategory.length === 0 ? (
                    <p className="text-sm text-ink-500">No expenses this month.</p>
                  ) : (
                    <ul className="divide-y divide-ink-100 text-sm">
                      {r.expenses.byCategory.map((c) => (
                        <li key={c.category} className="flex justify-between py-2">
                          <span>
                            {labelize(c.category)} ({c.count})
                          </span>
                          <strong>{formatINR(c.total)}</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              </div>
            </>
          )}
        </Async>
      )}
    </>
  );
}
