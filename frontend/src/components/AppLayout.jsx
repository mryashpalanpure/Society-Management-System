import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useGet, useMutate } from '../hooks/useApi';
import { post } from '../lib/api';
import { formatDateTime } from '../lib/format';
import {
  AlertTriangleIcon,
  BarChartIcon,
  BellIcon,
  BookOpenIcon,
  BuildingIcon,
  CloseIcon,
  DashboardIcon,
  HomeIcon,
  LandmarkIcon,
  LogOutIcon,
  MegaphoneIcon,
  MenuIcon,
  MessageSquareIcon,
  PanelLeftIcon,
  PhoneCallIcon,
  ReceiptIcon,
  ShieldIcon,
  UsersIcon,
  WalletIcon,
} from './Icons';

const COMMON = [
  { to: '/announcements', label: 'Notice board', icon: MegaphoneIcon },
  { to: '/complaints', label: 'Complaints', icon: MessageSquareIcon },
  { to: '/report', label: 'Monthly report', icon: BarChartIcon },
  { to: '/directory', label: 'Resident directory', icon: BookOpenIcon },
  { to: '/emergency', label: 'Emergency numbers', icon: PhoneCallIcon },
];

export const NAV = {
  SECRETARY: [
    { to: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
    { to: '/members', label: 'Residents', icon: UsersIcon },
    { to: '/collections', label: 'Collections', icon: WalletIcon },
    { to: '/defaulters', label: 'Defaulters', icon: AlertTriangleIcon },
    { to: '/expenses', label: 'Expenses', icon: ReceiptIcon },
    ...COMMON,
    { to: '/settings', label: 'Bank & UPI', icon: LandmarkIcon },
    { to: '/audit', label: 'Audit log', icon: ShieldIcon },
  ],
  MEMBER: [
    { to: '/payments', label: 'My payments', icon: WalletIcon },
    ...COMMON,
    { to: '/profile', label: 'My family', icon: HomeIcon },
  ],
  PLATFORM_ADMIN: [{ to: '/admin/societies', label: 'Societies', icon: BuildingIcon }],
};

const ROLE_LABEL = {
  SECRETARY: 'Secretary',
  MEMBER: 'Flat owner',
  PLATFORM_ADMIN: 'Admin',
};

function initialsOf(name = '') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'U'
  );
}

const linkClass = (collapsed) => ({ isActive }) =>
  `group relative flex items-center rounded-xl text-sm font-semibold transition ${
    collapsed ? 'justify-center px-2.5 py-2.5' : 'gap-3 px-3 py-2.5'
  } ${
    isActive
      ? 'bg-white/15 text-white shadow-sm'
      : 'text-brand-100/90 hover:bg-white/10 hover:text-white'
  }`;

function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { data } = useGet(
    ['notifications'],
    '/notifications',
    { limit: 5 },
    { refetchInterval: 60000 },
  );
  const markAll = useMutate(() => post('/notifications/read-all'), {
    invalidate: [['notifications']],
  });

  const unread = data?.unread ?? 0;
  const items = data?.items ?? [];
  const label = unread ? `Notifications, ${unread} unread` : 'Notifications';

  useEffect(() => {
    if (!open) return undefined;
    const onOutside = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="relative inline-flex h-10 items-center gap-2 rounded-xl border border-ink-200 bg-white px-3 text-sm font-semibold text-ink-700 shadow-sm transition hover:border-ink-300 hover:bg-ink-50"
      >
        <BellIcon className="h-[18px] w-[18px]" />
        <span className="hidden sm:inline">Alerts</span>
        {unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-[20px] place-items-center rounded-full bg-marigold-500 px-1 text-[11px] font-bold text-ink-900 ring-2 ring-white">
            {unread > 99 ? '99+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="region"
          aria-label="Recent notifications"
          className="fixed inset-x-3 top-16 z-40 overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-dropdown sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-ink-100 px-4 py-3">
            <div>
              <p className="font-display text-sm font-bold text-ink-900">Notifications</p>
              <p className="text-xs text-ink-500">{unread} unread</p>
            </div>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => markAll.mutate()}
                disabled={markAll.isPending}
                className="text-xs font-semibold text-brand-700 hover:underline disabled:opacity-50"
              >
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-72 divide-y divide-ink-100 overflow-y-auto">
            {items.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-ink-500">You are all caught up.</p>
            ) : (
              items.map((n) => (
                <Link
                  key={n._id}
                  to="/notifications"
                  onClick={() => setOpen(false)}
                  className={`block px-4 py-3 transition hover:bg-ink-50 ${
                    n.readAt ? 'opacity-70' : 'bg-brand-50/40'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        n.readAt ? 'bg-ink-200' : 'bg-marigold-500'
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink-900">{n.title}</p>
                      {n.body && (
                        <p className="mt-0.5 line-clamp-2 text-xs text-ink-500">{n.body}</p>
                      )}
                      <p className="mt-1 text-[11px] text-ink-500">
                        {formatDateTime(n.createdAt)}
                      </p>
                    </div>
                  </div>
                </Link>
              ))
            )}
          </div>
          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="block border-t border-ink-100 bg-ink-50/60 px-4 py-2.5 text-center text-xs font-semibold text-brand-700 transition hover:bg-ink-100"
          >
            View all notifications
          </Link>
        </div>
      )}
    </div>
  );
}

/** App shell: collapsible dark-green sidebar on desktop, slide-over drawer on mobile/tablet. */
export default function AppLayout() {
  const { user, role, society, building, flat, logout } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const items = NAV[role] || [];

  const signOut = async () => {
    setOpen(false);
    await logout();
    navigate('/login');
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const renderNav = (isCollapsed = false) => (
    <nav aria-label="Main" className="space-y-1">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            title={isCollapsed ? item.label : undefined}
            className={linkClass(isCollapsed)}
            onClick={() => setOpen(false)}
          >
            {({ isActive }) => (
              <>
                {isActive && !isCollapsed && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-marigold-400"
                  />
                )}
                {Icon && (
                  <Icon
                    className={`h-[18px] w-[18px] ${
                      isActive ? 'text-marigold-400' : 'text-brand-200 group-hover:text-white'
                    }`}
                  />
                )}
                {!isCollapsed && <span className="truncate">{item.label}</span>}
              </>
            )}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen bg-ink-50 lg:flex">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-brand-800 bg-brand-900 transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen ${
          collapsed ? 'w-[76px] p-3' : 'w-64 p-4'
        }`}
      >
        <div
          className={`mb-6 flex items-center ${
            collapsed ? 'flex-col gap-3' : 'justify-between gap-2 px-1'
          }`}
        >
          <Link
            to="/"
            className="flex min-w-0 items-center gap-2.5 font-display text-lg font-extrabold text-white"
          >
            <span
              aria-hidden="true"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-marigold-500 text-base font-extrabold text-ink-900 shadow-sm"
            >
              S
            </span>
            {!collapsed && <span className="truncate">SocietyHub</span>}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-brand-200 transition hover:bg-white/10 hover:text-white"
          >
            <PanelLeftIcon className="h-[18px] w-[18px]" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overflow-x-hidden pr-0.5">
          {renderNav(collapsed)}
        </div>

        <div className="mt-4 border-t border-white/10 pt-3">
          {!collapsed && user && (
            <div className="mb-2 flex items-center gap-2.5 rounded-xl bg-white/5 px-3 py-2">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-marigold-500/20 text-xs font-bold text-marigold-400">
                {initialsOf(user.name)}
              </span>
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-xs font-semibold text-white">{user.name}</p>
                <p className="truncate text-[11px] text-brand-200">
                  {ROLE_LABEL[role] || role}
                </p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={signOut}
            title={collapsed ? 'Sign out' : undefined}
            className={`flex w-full items-center rounded-xl text-sm font-semibold text-brand-100 transition hover:bg-white/10 hover:text-white ${
              collapsed ? 'justify-center px-2 py-2.5' : 'gap-3 px-3 py-2.5'
            }`}
          >
            <LogOutIcon className="h-[18px] w-[18px]" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-ink-100 bg-white/95 px-4 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-ink-200 bg-white text-ink-700 transition hover:bg-ink-50 lg:hidden"
            >
              <MenuIcon className="h-5 w-5" />
            </button>
            <div className="min-w-0 leading-tight">
              <p className="truncate font-display text-sm font-bold text-ink-900 sm:text-base">
                {society?.name || 'SocietyHub'}
              </p>
              {role === 'MEMBER' && building && flat ? (
                <p className="truncate text-xs text-ink-500">
                  {building.name} · Flat {flat.number}
                </p>
              ) : (
                <p className="truncate text-xs text-ink-500">{ROLE_LABEL[role] || 'Portal'}</p>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
            {role !== 'PLATFORM_ADMIN' && <NotificationBell />}
            <div className="hidden items-center gap-2.5 border-l border-ink-100 pl-3 sm:flex">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700 ring-1 ring-brand-100">
                {initialsOf(user?.name)}
              </span>
              <span className="max-w-[160px] truncate text-sm font-medium text-ink-700">
                {user?.name}
              </span>
            </div>
          </div>
        </header>

        {/* Mobile & tablet slide-over drawer */}
        {open && (
          <div className="fixed inset-0 z-40 flex lg:hidden">
            <div
              className="fixed inset-0 bg-ink-900/50 backdrop-blur-[1px]"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-brand-900 p-4 shadow-dropdown">
              <div className="mb-6 flex items-center justify-between gap-2">
                <Link
                  to="/"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2.5 font-display text-lg font-extrabold text-white"
                >
                  <span
                    aria-hidden="true"
                    className="grid h-9 w-9 place-items-center rounded-xl bg-marigold-500 text-base text-ink-900"
                  >
                    S
                  </span>
                  SocietyHub
                </Link>
                <button
                  type="button"
                  aria-label="Close menu"
                  onClick={() => setOpen(false)}
                  className="grid h-9 w-9 place-items-center rounded-lg text-brand-100 transition hover:bg-white/10"
                >
                  <CloseIcon className="h-5 w-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">{renderNav(false)}</div>
              <div className="mt-4 border-t border-white/10 pt-3">
                {user && (
                  <div className="mb-2 px-3 py-1.5 leading-tight">
                    <p className="truncate text-sm font-semibold text-white">{user.name}</p>
                    <p className="truncate text-xs text-brand-200">
                      {ROLE_LABEL[role] || role}
                      {role === 'MEMBER' && building && flat
                        ? ` · ${building.name}-${flat.number}`
                        : ''}
                    </p>
                  </div>
                )}
                <button
                  type="button"
                  onClick={signOut}
                  className="flex w-full items-center gap-3 rounded-xl bg-white/10 px-3.5 py-2.5 text-left text-sm font-semibold text-white transition hover:bg-white/15"
                >
                  <LogOutIcon className="h-[18px] w-[18px]" />
                  <span>Sign out</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6 sm:py-6 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
