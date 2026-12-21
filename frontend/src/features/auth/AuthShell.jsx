import { Link } from 'react-router-dom';
import { CheckCircleIcon } from '../../components/Icons';

const HIGHLIGHTS = [
  'Maintenance, festival collections & instant PDF receipts',
  'Transparent monthly income & expense reports',
  'Society-wide notice board, complaints & emergency directory',
];

/** Split layout shared by login / registration screens. */
export default function AuthShell({ title, subtitle, children, wide = false }) {
  return (
    <div className="min-h-screen bg-ink-50 lg:grid lg:grid-cols-[minmax(360px,460px)_1fr]">
      <aside className="hidden flex-col justify-between bg-brand-900 p-10 text-white lg:flex">
        <Link
          to="/login"
          className="flex items-center gap-2.5 font-display text-2xl font-extrabold"
        >
          <span
            aria-hidden="true"
            className="grid h-10 w-10 place-items-center rounded-xl bg-marigold-500 text-ink-900 shadow-sm"
          >
            S
          </span>
          SocietyHub
        </Link>
        <div>
          <p className="font-display text-4xl font-extrabold leading-tight">
            No more notebooks.
            <br />
            <span className="text-marigold-400">Modern society living.</span>
          </p>
          <p className="mt-4 max-w-sm text-brand-100">
            One clean, transparent workspace for secretaries and flat owners to manage every
            society record effortlessly.
          </p>
          <ul className="mt-8 space-y-3">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-start gap-2.5 text-sm text-brand-100">
                <CheckCircleIcon className="mt-0.5 h-4 w-4 text-marigold-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-brand-200/80">
          Secure multi-tenant society management platform.
        </p>
      </aside>

      <div className="flex flex-col">
        <header className="flex items-center gap-2.5 border-b border-ink-100 bg-brand-900 px-4 py-3.5 text-white lg:hidden">
          <Link to="/login" className="flex items-center gap-2 font-display text-lg font-extrabold">
            <span
              aria-hidden="true"
              className="grid h-8 w-8 place-items-center rounded-lg bg-marigold-500 text-sm text-ink-900"
            >
              S
            </span>
            SocietyHub
          </Link>
        </header>

        <main className="flex flex-1 items-start justify-center px-4 py-8 sm:px-8 sm:py-10 lg:items-center">
          <div
            className={`w-full rounded-2xl border border-ink-100 bg-white p-5 shadow-card sm:p-8 ${
              wide ? 'max-w-3xl' : 'max-w-md'
            }`}
          >
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{title}</h1>
            {subtitle && <p className="mt-2 text-sm text-ink-500 sm:text-[15px]">{subtitle}</p>}
            <div className="mt-6 sm:mt-8">{children}</div>
          </div>
        </main>
      </div>
    </div>
  );
}
