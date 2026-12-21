import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { QueryClientContext } from '@tanstack/react-query';
import { get, post, tokenStore } from '../lib/api';

export const AuthContext = createContext(null);

/** Holds the signed-in user (+ society, building, flat) and exposes login / logout. */
export function AuthProvider({ children }) {
  const queryClient = useContext(QueryClientContext);
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(Boolean(tokenStore.get()));

  const loadMe = useCallback(async () => {
    const me = await get('/auth/me');
    setSession(me);
    return me;
  }, []);

  const logout = useCallback(async () => {
    const tokens = tokenStore.get();
    tokenStore.clear();
    setSession(null);
    queryClient?.clear();
    if (tokens?.refreshToken)
      await post('/auth/logout', { refreshToken: tokens.refreshToken }).catch(() => undefined);
  }, [queryClient]);

  useEffect(() => {
    if (!tokenStore.get()) return undefined;
    loadMe()
      .catch(() => tokenStore.clear())
      .finally(() => setLoading(false));
    const onForcedLogout = () => {
      queryClient?.clear();
      setSession(null);
    };
    window.addEventListener('societyhub:logout', onForcedLogout);
    return () => window.removeEventListener('societyhub:logout', onForcedLogout);
  }, [loadMe, queryClient]);

  const login = useCallback(
    async (identifier, password) => {
      const { accessToken, refreshToken } = await post('/auth/login', {
        login: identifier,
        password,
      });
      queryClient?.clear();
      tokenStore.set({ accessToken, refreshToken });
      return loadMe();
    },
    [loadMe, queryClient],
  );

  const value = useMemo(
    () => ({
      user: session?.user ?? null,
      society: session?.society ?? null,
      building: session?.building ?? null,
      flat: session?.flat ?? null,
      role: session?.user?.role ?? null,
      loading,
      login,
      logout,
      refresh: loadMe,
    }),
    [session, loading, login, logout, loadMe],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

export const homePathFor = (role) =>
  ({ SECRETARY: '/dashboard', MEMBER: '/payments', PLATFORM_ADMIN: '/admin/societies' })[role] ||
  '/login';
