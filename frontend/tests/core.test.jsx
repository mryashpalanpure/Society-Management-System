import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/api', async () => {
  const { mockApiModule } = await import('./mockApi');
  return mockApiModule();
});
import * as api from '../src/lib/api';
import { AuthProvider, homePathFor, useAuth } from '../src/context/AuthContext';
import ProtectedRoute from '../src/components/ProtectedRoute';
import AppLayout, { NAV } from '../src/components/AppLayout';
import SecureFile from '../src/components/SecureFile';
import BuildingPicker from '../src/components/BuildingPicker';
import App from '../src/App';
import { Async, Button, EmptyState, ErrorState, Field, StatusBadge } from '../src/components/ui';
import { useGet, useMutate } from '../src/hooks/useApi';
import { apiError, makeAuth, renderWithProviders, routeApi } from './utils';

const guarded = (roles, auth) =>
  renderWithProviders(
    <Routes>
      <Route path="/login" element={<p>Login page</p>} />
      <Route path="/dashboard" element={<p>Secretary home</p>} />
      <Route path="/payments" element={<p>Member home</p>} />
      <Route element={<ProtectedRoute roles={roles} />}>
        <Route path="/secret" element={<p>Secret area</p>} />
      </Route>
    </Routes>,
    { route: '/secret', auth },
  );

describe('ProtectedRoute', () => {
  it('sends anonymous visitors to /login', () => {
    guarded(['SECRETARY'], makeAuth('SECRETARY', { user: null, role: null }));
    expect(screen.getByText('Login page')).toBeInTheDocument();
  });
  it('lets the right role in', () => {
    guarded(['SECRETARY'], makeAuth('SECRETARY'));
    expect(screen.getByText('Secret area')).toBeInTheDocument();
  });
  it('bounces other roles to their own home', () => {
    guarded(['SECRETARY'], makeAuth('MEMBER'));
    expect(screen.getByText('Member home')).toBeInTheDocument();
    expect(screen.queryByText('Secret area')).not.toBeInTheDocument();
  });
  it('allows any signed-in role when no roles are given', () => {
    guarded(undefined, makeAuth('MEMBER'));
    expect(screen.getByText('Secret area')).toBeInTheDocument();
  });
  it('shows a loader while the session is being restored', () => {
    guarded(['SECRETARY'], makeAuth('SECRETARY', { loading: true, user: null }));
    expect(screen.getByText('Checking your session…')).toBeInTheDocument();
  });
});

function Probe() {
  const { user, role, login, logout, loading } = useAuth();
  return (
    <div>
      <p>{loading ? 'loading' : user ? `in:${user.name}:${role}` : 'out'}</p>
      <button onClick={() => login('sec', 'pw').catch(() => undefined)}>login</button>
      <button onClick={logout}>logout</button>
    </div>
  );
}
const withProvider = () =>
  render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
const me = { user: { name: 'Meenal', role: 'SECRETARY' }, society: { name: 'Prayosha' } };

describe('AuthProvider', () => {
  it('starts logged out when there is no token', () => {
    withProvider();
    expect(screen.getByText('out')).toBeInTheDocument();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('restores a stored session through /auth/me', async () => {
    api.tokenStore.set({ accessToken: 'a', refreshToken: 'r' });
    api.get.mockResolvedValue(me);
    withProvider();
    expect(await screen.findByText('in:Meenal:SECRETARY')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/auth/me');
  });

  it('drops an invalid stored session', async () => {
    api.tokenStore.set({ accessToken: 'a', refreshToken: 'r' });
    api.get.mockRejectedValue(apiError('expired', 401));
    withProvider();
    expect(await screen.findByText('out')).toBeInTheDocument();
    expect(api.tokenStore.get()).toBeNull();
  });

  it('logs in (stores tokens, loads profile) and logs out (revokes refresh token)', async () => {
    const user = userEvent.setup();
    api.post.mockResolvedValueOnce({ accessToken: 'acc', refreshToken: 'ref' });
    api.get.mockResolvedValue(me);
    withProvider();
    await user.click(screen.getByText('login'));
    expect(await screen.findByText('in:Meenal:SECRETARY')).toBeInTheDocument();
    expect(api.post).toHaveBeenCalledWith('/auth/login', { login: 'sec', password: 'pw' });
    expect(api.tokenStore.get()).toEqual({ accessToken: 'acc', refreshToken: 'ref' });

    api.post.mockResolvedValueOnce({});
    await user.click(screen.getByText('logout'));
    expect(await screen.findByText('out')).toBeInTheDocument();
    expect(api.post).toHaveBeenLastCalledWith('/auth/logout', { refreshToken: 'ref' });
    expect(api.tokenStore.get()).toBeNull();
  });

  it('a failed login leaves the user out', async () => {
    const user = userEvent.setup();
    api.post.mockRejectedValueOnce(apiError('Invalid credentials', 401));
    withProvider();
    await user.click(screen.getByText('login'));
    expect(screen.getByText('out')).toBeInTheDocument();
  });

  it('reacts to a forced logout event (refresh token rejected)', async () => {
    api.tokenStore.set({ accessToken: 'a', refreshToken: 'r' });
    api.get.mockResolvedValue(me);
    withProvider();
    await screen.findByText('in:Meenal:SECRETARY');
    act(() => window.dispatchEvent(new Event('societyhub:logout')));
    expect(await screen.findByText('out')).toBeInTheDocument();
  });

  it('useAuth outside a provider throws and homePathFor maps roles', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Probe />)).toThrow(/AuthProvider/);
    spy.mockRestore();
    expect(homePathFor('SECRETARY')).toBe('/dashboard');
    expect(homePathFor('MEMBER')).toBe('/payments');
    expect(homePathFor('PLATFORM_ADMIN')).toBe('/admin/societies');
    expect(homePathFor('x')).toBe('/login');
  });
});

describe('AppLayout', () => {
  const layout = (role, auth) =>
    renderWithProviders(
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<p>Page body</p>} />
        </Route>
        <Route path="/login" element={<p>Login page</p>} />
      </Routes>,
      { role, auth },
    );

  it('shows the secretary navigation and society name', async () => {
    routeApi(api, { '/notifications': { items: [], unread: 3 } });
    layout('SECRETARY');
    for (const item of NAV.SECRETARY)
      expect(screen.getAllByRole('link', { name: item.label }).length).toBeGreaterThan(0);
    expect(screen.getByText('Prayosha Prime A')).toBeInTheDocument();
    expect(screen.getByText('Page body')).toBeInTheDocument();
    expect(await screen.findByLabelText('Notifications, 3 unread')).toBeInTheDocument();
  });

  it('members get their own menu and building/flat label, not secretary links', () => {
    routeApi(api, { '/notifications': { items: [], unread: 0 } });
    layout('MEMBER');
    expect(screen.getAllByRole('link', { name: 'My payments' }).length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: 'Buildings & flats' })).not.toBeInTheDocument();
    expect(screen.getByText('A1 · Flat 101')).toBeInTheDocument();
  });

  it('platform admin sees only societies and no notification bell', () => {
    layout('PLATFORM_ADMIN');
    expect(screen.getAllByRole('link', { name: 'Societies' }).length).toBeGreaterThan(0);
    expect(screen.queryByLabelText(/Notifications/)).not.toBeInTheDocument();
  });

  it('toggles the mobile menu and signs out', async () => {
    routeApi(api, { '/notifications': { items: [], unread: 0 } });
    const user = userEvent.setup();
    const { auth } = layout('MEMBER');
    const toggle = screen.getByRole('button', { name: 'Open menu' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getAllByRole('button', { name: 'Sign out' })[1]);
    expect(auth.logout).toHaveBeenCalled();
    expect(await screen.findByText('Login page')).toBeInTheDocument();
  });
});

describe('ui primitives', () => {
  it('Field wires label, hint and error accessibly', () => {
    const { rerender } = render(<Field label="Email" hint="We never share it" />);
    expect(screen.getByLabelText('Email')).toHaveAccessibleDescription('We never share it');
    rerender(<Field label="Email" error="Required" />);
    expect(screen.getByLabelText('Email')).toBeInvalid();
    expect(screen.getByRole('alert')).toHaveTextContent('Required');
  });
  it('Button shows a spinner and is disabled while loading', () => {
    render(<Button loading>Save</Button>);
    expect(screen.getByRole('button')).toBeDisabled();
    expect(screen.getByRole('status', { name: 'Loading' })).toBeInTheDocument();
  });
  it('StatusBadge and EmptyState', () => {
    render(
      <>
        <StatusBadge status="IN_PROGRESS" />
        <EmptyState title="Nothing" hint="Add one" action={<button>Go</button>} />
      </>,
    );
    expect(screen.getByText('In progress')).toBeInTheDocument();
    expect(screen.getByText('Add one')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Go' })).toBeInTheDocument();
  });
  it('ErrorState offers a retry', async () => {
    const retry = vi.fn();
    render(<ErrorState error={apiError('Boom', 500)} onRetry={retry} />);
    expect(screen.getByText('Boom')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalled();
    render(<ErrorState />);
    expect(screen.getAllByText('Something went wrong').length).toBeGreaterThan(0);
  });
  it('Async renders loading, error, empty and data', () => {
    const base = { refetch: vi.fn() };
    const view = (query, empty) =>
      render(
        <Async query={query} empty={empty}>
          {(d) => <p>data:{JSON.stringify(d)}</p>}
        </Async>,
      );
    view({ ...base, isPending: true });
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    view({ ...base, isPending: false, isError: true, error: apiError('x') });
    expect(screen.getByRole('alert')).toBeInTheDocument();
    view({ ...base, isPending: false, isError: false, data: [] }, <p>empty list</p>);
    expect(screen.getByText('empty list')).toBeInTheDocument();
    view({ ...base, isPending: false, isError: false, data: { items: [] } }, <p>empty page</p>);
    expect(screen.getByText('empty page')).toBeInTheDocument();
    view({ ...base, isPending: false, isError: false, data: [1] }, <p>never</p>);
    expect(screen.getByText('data:[1]')).toBeInTheDocument();
  });
});

describe('hooks', () => {
  function Hooked() {
    const q = useGet(['k'], '/thing', { a: 1 });
    const m = useMutate((v) => api.post('/thing', v), {
      invalidate: [['k']],
      onSuccess: () => undefined,
    });
    return (
      <div>
        <p>{q.data ? q.data.name : 'none'}</p>
        <button onClick={() => m.mutate({ x: 1 })}>save</button>
      </div>
    );
  }
  it('useGet fetches and useMutate invalidates (refetch)', async () => {
    let name = 'first';
    routeApi(api, {
      '/thing': () => ({ name }),
      'POST /thing': () => {
        name = 'second';
        return {};
      },
    });
    renderWithProviders(<Hooked />);
    expect(await screen.findByText('first')).toBeInTheDocument();
    expect(api.get).toHaveBeenCalledWith('/thing', { a: 1 });
    await userEvent.click(screen.getByText('save'));
    expect(await screen.findByText('second')).toBeInTheDocument();
  });
});

describe('SecureFile', () => {
  it('shows an authenticated image from a blob URL', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:img');
    URL.revokeObjectURL = vi.fn();
    api.fetchBlob.mockResolvedValue(new Blob(['x'], { type: 'image/png' }));
    const { unmount } = render(<SecureFile fileKey="soc/qr/a.png" alt="QR" />);
    expect(await screen.findByAltText('QR')).toHaveAttribute('src', 'blob:img');
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:img');
  });
  it('links PDFs, reports errors and renders nothing without a key', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:pdf');
    api.fetchBlob.mockResolvedValueOnce(new Blob(['%PDF'], { type: 'application/pdf' }));
    render(<SecureFile fileKey="soc/bills/a.pdf" alt="Bill" />);
    expect(await screen.findByRole('link', { name: 'Open PDF' })).toHaveAttribute(
      'href',
      'blob:pdf',
    );
    api.fetchBlob.mockRejectedValueOnce(new Error('404'));
    render(<SecureFile fileKey="soc/bills/missing.pdf" alt="Bill" />);
    expect(await screen.findByText('Could not load the file.')).toBeInTheDocument();
    const { container } = render(<SecureFile alt="none" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('BuildingPicker', () => {
  it('toggles buildings in the selection', async () => {
    routeApi(api, {
      '/buildings': [
        { _id: 'b1', name: 'A1' },
        { _id: 'b2', name: 'A2' },
      ],
    });
    const onChange = vi.fn();
    renderWithProviders(<BuildingPicker value={['b1']} onChange={onChange} />);
    const a2 = await screen.findByLabelText('Building A2');
    expect(screen.getByLabelText('Building A1')).toBeChecked();
    await userEvent.click(a2);
    expect(onChange).toHaveBeenCalledWith(['b1', 'b2']);
    await userEvent.click(screen.getByLabelText('Building A1'));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});

describe('App routing', () => {
  const renderApp = (route, role) => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    api.tokenStore.set({ accessToken: 'a', refreshToken: 'r' });
    api.get.mockImplementation(async (url) => {
      if (url === '/auth/me')
        return {
          user: { name: 'Pat', role },
          society: { name: 'Prayosha Prime A' },
          building: { name: 'A1' },
          flat: { number: '101' },
        };
      if (url === '/notifications') return { items: [], unread: 0 };
      return [];
    });
    api.getPage.mockResolvedValue({
      items: [],
      meta: { total: 0, page: 1, limit: 20, totalPages: 1 },
    });
    return render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[route]}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it('anonymous users land on the login page', async () => {
    api.tokenStore.clear();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/members']}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
  });

  it('public registration pages are reachable without a session', async () => {
    api.tokenStore.clear();
    api.get.mockResolvedValue([]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={['/register-society']}>
          <AuthProvider>
            <App />
          </AuthProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByRole('heading', { name: 'Register your society' }),
    ).toBeInTheDocument();
  });

  it('a secretary is routed from / to the dashboard', async () => {
    renderApp('/', 'SECRETARY');
    expect(await screen.findByText(/Namaste, Pat/)).toBeInTheDocument();
  });

  it('a member is routed from / to My payments and cannot open secretary pages', async () => {
    renderApp('/', 'MEMBER');
    expect(await screen.findByRole('heading', { name: 'My payments' })).toBeInTheDocument();
  });

  it('a member opening a secretary URL is redirected', async () => {
    renderApp('/members', 'MEMBER');
    expect(await screen.findByRole('heading', { name: 'My payments' })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: 'Residents' })).not.toBeInTheDocument(),
    );
  });

  it('platform admin gets the societies page', async () => {
    renderApp('/', 'PLATFORM_ADMIN');
    expect(await screen.findByRole('heading', { name: 'Societies' })).toBeInTheDocument();
  });

  it('unknown URLs fall back to home', async () => {
    renderApp('/nope/nothing', 'SECRETARY');
    expect(await screen.findByText(/Namaste, Pat/)).toBeInTheDocument();
  });
});
