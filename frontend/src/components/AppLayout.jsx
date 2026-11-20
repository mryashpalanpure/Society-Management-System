import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useGet } from '../hooks/useApi';

const COMMON = [
  { to: '/announcements', label: 'Notice board' },
  { to: '/complaints', label: 'Complaints' },
  { to: '/polls', label: 'Polls' },
  { to: '/report', label: 'Monthly report' },
  { to: '/directory', label: 'Resident directory' },
  { to: '/emergency', label: 'Emergency numbers' },
];

export const NAV = {
  SECRETARY: [
    { to: '/dashboard', label: 'Dashboard' },
    { to: '/members', label: 'Residents' },
    { to: '/buildings', label: 'Buildings & flats' },
    { to: '/collections', label: 'Collections' },
    { to: '/defaulters', label: 'Defaulters' },
    { to: '/expenses', label: 'Expenses' },
    ...COMMON,
    { to: '/settings', label: 'Bank & UPI' },
    { to: '/audit', label: 'Audit log' },
  ],
  MEMBER: [
    { to: '/payments', label: 'My payments' },
    ...COMMON,
    { to: '/profile', label: 'My family' },
  ],
  PLATFORM_ADMIN: [{ to: '/admin/societies', label: 'Societies' }],
};

const linkClass = ({ isActive }) =>
  `block rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
    isActive ? 'bg-white/15 text-white' : 'text-brand-100 hover:bg-white/10 hover:text-white'
  }`;

function NotificationBell() {
  const { data } = useGet(
    ['notifications'],
    '/notifications',
    { limit: 1 },
    { refetchInterval: 60000 },
  );
  const unread = data?.unread ?? 0;
  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';
  return (
    <Link
      to="/notifications"
      aria-label={label}
      className="relative rounded-xl border border-ink-200 bg-white px-3 py-2 text-sm font-semibold text-ink-700 hover:bg-ink-50"
    >
      Alerts
      {unread > 0 && (
        <span className="absolute -right-1.5 -top-1.5 min-w-[20px] rounded-full bg-marigold-500 px-1.5 text-center text-xs font-bold text-ink-900">
          {unread}
        </span>
      )}
    </Link>
  );
}

/** App shell: dark sidebar on desktop, slide-down menu on mobile. */
export default function AppLayout() {
  const { user, role, society, building, flat, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const items = NAV[role] || [];

  const signOut = async () => {
    await logout();
    navigate('/login');
  };

  const nav = (
    <nav aria-label="Main" className="space-y-1">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} className={linkClass} onClick={() => setOpen(false)}>
          {item.label}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen lg:flex">
      <aside className="hidden w-64 shrink-0 flex-col bg-brand-900 p-5 lg:flex">
        <Link
          to="/"
          className="mb-8 flex items-center gap-2.5 font-display text-xl font-extrabold text-white"
        >
          <span
            aria-hidden
            className="grid h-9 w-9 place-items-center rounded-xl bg-marigold-500 text-ink-900"
          >
            S
          </span>
          SocietyHub
        </Link>
        <div className="flex-1 overflow-y-auto">{nav}</div>
        <button
          onClick={signOut}
          className="mt-4 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold text-brand-100 hover:bg-white/10"
        >
          Sign out
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-ink-100 bg-white/90 px-4 py-3 backdrop-blur sm:px-6">
          <div className="flex items-center gap-3">
            <button
              aria-label="Open menu"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="rounded-xl border border-ink-200 px-3 py-2 text-sm font-semibold lg:hidden"
            >
              Menu
            </button>
            <div className="leading-tight">
              <p className="font-display text-base font-bold">{society?.name || 'SocietyHub'}</p>
              {role === 'MEMBER' && building && flat && (
                <p className="text-xs text-ink-500">
                  {building.name} · Flat {flat.number}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-3">
            {role !== 'PLATFORM_ADMIN' && <NotificationBell />}
            <span className="hidden text-sm text-ink-500 sm:block">{user?.name}</span>
          </div>
        </header>

        {open && (
          <div className="border-b border-ink-100 bg-brand-900 p-4 lg:hidden">
            {nav}
            <button
              onClick={signOut}
              className="mt-3 w-full rounded-xl bg-white/10 px-3.5 py-2.5 text-left text-sm font-semibold text-white"
            >
              Sign out
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
