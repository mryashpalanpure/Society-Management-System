import { forwardRef, useId, useState } from 'react';
import { labelize, statusTone } from '../lib/format';

const BUTTONS = {
  primary:
    'bg-brand-700 text-white shadow-sm hover:bg-brand-800 active:scale-[0.98] focus-visible:outline-brand-700',
  accent:
    'bg-marigold-500 text-ink-900 shadow-sm hover:bg-marigold-400 active:scale-[0.98]',
  secondary:
    'border border-ink-200 bg-white text-ink-900 shadow-sm hover:bg-ink-50 hover:border-ink-300 active:scale-[0.98]',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-700 active:scale-[0.98]',
  ghost: 'text-brand-700 hover:bg-brand-50 active:bg-brand-100/70',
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

function EyeIcon({ off = false }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {off ? (
        <>
          <path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.86 21.86 0 0 1 5.06-5.94" />
          <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-2.16 3.19" />
          <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
          <line x1="1" y1="1" x2="23" y2="23" />
        </>
      ) : (
        <>
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

function PasswordToggle({ shown, onToggle }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? 'Hide password' : 'Show password'}
      aria-pressed={shown}
      className="absolute inset-y-0 right-0 flex items-center px-3 text-ink-500 transition hover:text-ink-900 focus:outline-none focus-visible:text-brand-700"
    >
      <EyeIcon off={shown} />
    </button>
  );
}

export const Field = forwardRef(function Field(
  { label, error, hint, as: Tag = 'input', type, id, className = '', children, ...props },
  ref,
) {
  const auto = useId();
  const fieldId = id || auto;
  const [showPassword, setShowPassword] = useState(false);
  const isPassword = Tag === 'input' && type === 'password';
  const resolvedType = isPassword && showPassword ? 'text' : type;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;
  const cls = `input ${error ? 'input-error' : ''} ${isPassword ? 'pr-11' : ''} ${className}`;
  const inputEl = (
    <Tag
      ref={ref}
      id={fieldId}
      type={resolvedType}
      className={cls}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={describedBy}
      {...props}
    >
      {children}
    </Tag>
  );
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={fieldId} className="block text-sm font-semibold text-ink-700">
          {label}
        </label>
      )}
      {isPassword ? (
        <div className="relative">
          {inputEl}
          <PasswordToggle shown={showPassword} onToggle={() => setShowPassword((v) => !v)} />
        </div>
      ) : (
        inputEl
      )}
      {error && (
        <p id={`${fieldId}-error`} role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={`${fieldId}-hint`} className="text-xs text-ink-500">
          {hint}
        </p>
      )}
    </div>
  );
});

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

export const Skeleton = ({ className = 'h-4 w-full' }) => (
  <div aria-hidden="true" className={`skeleton ${className}`} />
);

export const SkeletonCards = ({ count = 3 }) => (
  <div className="space-y-3" aria-label="Loading">
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className="card space-y-2.5">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-3.5 w-2/3" />
        <Skeleton className="h-3.5 w-1/2" />
      </div>
    ))}
  </div>
);

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/50 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-ink-100 bg-white p-5 shadow-dropdown sm:p-6">
        <h2 id="confirm-dialog-title" className="text-lg font-bold text-ink-900">
          {title}
        </h2>
        {message && <p className="mt-2 text-sm text-ink-500">{message}</p>}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            {cancelLabel}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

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
  <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
    <div className="min-w-0">
      <h1 className="truncate text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1 text-sm text-ink-500 sm:text-[15px]">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

export const Stat = ({ label, value, tone = 'text-ink-900', hint, icon }) => (
  <div className="card relative flex h-full flex-col justify-between">
    {icon && (
      <span
        aria-hidden="true"
        className="absolute right-4 top-4 grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-700"
      >
        {icon}
      </span>
    )}
    <p
      className={`text-xs font-semibold uppercase tracking-wide text-ink-500 sm:text-sm sm:normal-case sm:tracking-normal ${
        icon ? 'pr-11' : ''
      }`}
    >
      {label}
    </p>
    <p className={`mt-2 font-display text-2xl font-extrabold tabular-nums sm:text-3xl ${tone}`}>
      {value}
    </p>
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
