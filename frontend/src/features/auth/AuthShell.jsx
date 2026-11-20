import { Link } from 'react-router-dom';

/** Split layout shared by login / registration screens. */
export default function AuthShell({ title, subtitle, children, wide = false }) {
  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[minmax(320px,440px)_1fr]">
      <aside className="hidden flex-col justify-between bg-brand-900 p-10 text-white lg:flex">
        <Link
          to="/login"
          className="flex items-center gap-2.5 font-display text-2xl font-extrabold"
        >
          <span
            aria-hidden
            className="grid h-10 w-10 place-items-center rounded-xl bg-marigold-500 text-ink-900"
          >
            S
          </span>
          SocietyHub
        </Link>
        <div>
          <p className="font-display text-4xl font-extrabold leading-tight">
            No more notebooks.
            <br />
            <span className="text-marigold-400">No more door-to-door chanda.</span>
          </p>
          <p className="mt-4 max-w-sm text-brand-100">
            Maintenance, festival collections, expenses, notices and emergency numbers - one
            transparent home for your society.
          </p>
        </div>
        <p className="text-sm text-brand-200">Built for societies like Prayosha Prime A.</p>
      </aside>
      <main className="flex items-start justify-center px-4 py-10 sm:px-8 lg:items-center">
        <div className={`w-full ${wide ? 'max-w-3xl' : 'max-w-md'}`}>
          <h1 className="text-3xl font-extrabold">{title}</h1>
          {subtitle && <p className="mt-2 text-ink-500">{subtitle}</p>}
          <div className="mt-8">{children}</div>
        </div>
      </main>
    </div>
  );
}
