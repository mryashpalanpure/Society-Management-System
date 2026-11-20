import { render } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { AuthContext } from '../src/context/AuthContext';

export const makeAuth = (role = 'SECRETARY', overrides = {}) => ({
  user: {
    _id: 'u1',
    name: 'Test User',
    role,
    mobile: '9876543210',
    family: { headName: 'Test User', members: [] },
    emergencyContact: { name: 'Em', relation: 'Brother', mobile: '9123456780' },
  },
  role,
  society: { _id: 's1', name: 'Prayosha Prime A' },
  building: { _id: 'b1', name: 'A1' },
  flat: { _id: 'f1', number: '101' },
  loading: false,
  login: vi.fn(),
  logout: vi.fn().mockResolvedValue(undefined),
  refresh: vi.fn().mockResolvedValue({}),
  ...overrides,
});

/**
 * Renders a component with router, react-query and a fake auth session.
 * `path` lets the component read route params (e.g. "/collections/:id" + route "/collections/c1").
 */
export function renderWithProviders(
  ui,
  { route = '/', path, role = 'SECRETARY', auth, extraRoutes } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  const value = auth || makeAuth(role);
  const content = path ? (
    <Routes>
      <Route path={path} element={ui} />
      {extraRoutes}
    </Routes>
  ) : (
    ui
  );
  const utils = render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider value={value}>
        <MemoryRouter initialEntries={[route]}>{content}</MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return { ...utils, auth: value, client };
}

/** Route table -> api mock. Keys: "GET /members", "POST /auth/login" or just "/members" for any method. */
export function routeApi(api, routes) {
  const resolve = (method, url, arg) => {
    const handler = routes[`${method} ${url}`] ?? routes[url];
    if (handler === undefined) return Promise.reject(new Error(`Unmocked ${method} ${url}`));
    return Promise.resolve(typeof handler === 'function' ? handler(arg) : handler);
  };
  api.get.mockImplementation((url, params) => resolve('GET', url, params));
  api.getPage.mockImplementation((url, params) => resolve('GET', url, params));
  api.post.mockImplementation((url, body) => resolve('POST', url, body));
  api.patch.mockImplementation((url, body) => resolve('PATCH', url, body));
  api.put.mockImplementation((url, body) => resolve('PUT', url, body));
  api.del.mockImplementation((url) => resolve('DELETE', url));
}

export const apiError = (message, status = 400, code = 'BAD_REQUEST') =>
  Object.assign(new Error(message), {
    response: { status, data: { success: false, error: { code, message } } },
  });

export const page = (items, extra = {}) => ({
  items,
  meta: { total: items.length, page: 1, limit: 20, totalPages: 1, ...extra },
});
