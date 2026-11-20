import { useId } from 'react';
import { labelize, statusTone } from '../lib/format';

const BUTTONS = {
  primary: 'bg-brand-700 text-white hover:bg-brand-800 focus-visible:outline-brand-700',
  accent: 'bg-marigold-500 text-ink-900 hover:bg-marigold-400',
  secondary: 'border border-ink-200 bg-white text-ink-900 hover:bg-ink-50',
  danger: 'bg-red-600 text-white hover:bg-red-700',
  ghost: 'text-brand-700 hover:bg-brand-50',
};

export function Button({
  variant = 'primary',
  loading = false,
  className = '',
  children,
  disabled,
  ...props
}) {
  return (
    <button
      type="button"
      disabled={disabled || loading}
      className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60 ${BUTTONS[variant]} ${className}`}
      {...props}
    >
      {loading && <Spinner size={16} />}
      {children}
    </button>
  );
}

export function Field({
  label,
  error,
  hint,
  as: Tag = 'input',
  id,
  className = '',
  children,
  ...props
}) {
  const auto = useId();
  const fieldId = id || auto;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;
  const cls = `input ${error ? 'input-error' : ''} ${className}`;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={fieldId} className="block text-sm font-semibold text-ink-700">
          {label}
        </label>
      )}
      <Tag
        id={fieldId}
        className={cls}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        {...props}
      >
        {children}
      </Tag>
      {error ? (
        <p id={`${fieldId}-error`} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${fieldId}-hint`} className="text-xs text-ink-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export const Select = (props) => <Field as="select" {...props} />;
export const Textarea = (props) => <Field as="textarea" rows={3} {...props} />;

export const Card = ({ className = '', children, ...props }) => (
  <section className={`card ${className}`} {...props}>
    {children}
  </section>
);

const TONE_CLASSES = {
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  blue: 'bg-sky-50 text-sky-800 ring-sky-200',
  amber: 'bg-marigold-100 text-marigold-600 ring-marigold-400/40',
  red: 'bg-red-50 text-red-700 ring-red-200',
  gray: 'bg-ink-100 text-ink-700 ring-ink-200',
};

export const Badge = ({ tone = 'gray', children }) => (
  <span
    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONE_CLASSES[tone]}`}
  >
    {children}
  </span>
);

export const StatusBadge = ({ status }) => (
  <Badge tone={statusTone(status)}>{labelize(status)}</Badge>
);

export function Spinner({ size = 24 }) {
  return (
    <svg
      role="status"
      aria-label="Loading"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      className="animate-spin text-brand-600"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke="currentColor"
        strokeWidth="3"
        fill="none"
        opacity=".25"
      />
      <path
        d="M21 12a9 9 0 0 0-9-9"
        stroke="currentColor"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const LoadingBlock = ({ label = 'Loading…' }) => (
  <div className="flex items-center justify-center gap-3 py-16 text-ink-500">
    <Spinner />
    <span>{label}</span>
  </div>
);

export function ErrorState({ error, onRetry }) {
  const message = error?.response?.data?.error?.message || error?.message || 'Something went wrong';
  return (
    <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800">
      <p className="font-semibold">We could not load this.</p>
      <p className="mt-1 text-sm">{message}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export const EmptyState = ({ title, hint, action }) => (
  <div className="rounded-2xl border border-dashed border-ink-200 bg-white/60 px-6 py-12 text-center">
    <p className="font-display text-lg font-semibold text-ink-700">{title}</p>
    {hint && <p className="mx-auto mt-1 max-w-md text-sm text-ink-500">{hint}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const PageHeader = ({ title, subtitle, actions }) => (
  <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-ink-500">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
  </div>
);

export const Stat = ({ label, value, tone = 'text-ink-900', hint }) => (
  <div className="card">
    <p className="text-sm font-semibold text-ink-500">{label}</p>
    <p className={`mt-1 font-display text-3xl font-extrabold ${tone}`}>{value}</p>
    {hint && <p className="mt-1 text-xs text-ink-500">{hint}</p>}
  </div>
);

export const FormError = ({ error }) =>
  error ? (
    <p role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
      {error}
    </p>
  ) : null;

/** Renders loading / error / data for a react-query result. */
export function Async({ query, children, empty }) {
  if (query.isPending) return <LoadingBlock />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => query.refetch()} />;
  const data = query.data;
  const isEmpty = Array.isArray(data) ? data.length === 0 : data?.items && data.items.length === 0;
  if (empty && isEmpty) return empty;
  return children(data);
}
