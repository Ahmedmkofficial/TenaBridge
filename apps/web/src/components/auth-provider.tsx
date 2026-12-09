'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getAccessToken,
  getCurrentUser,
  getSessionEpoch,
  initializeSession,
  logout as apiLogout,
  setClientSession,
  subscribeSession,
} from '@/lib/api-client';
import type { AuthSession, UserSummary } from '@/lib/types';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  user: UserSummary | null;
  status: AuthStatus;
  setSession: (session: AuthSession) => void;
  clearSession: () => void;
  logoutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(() => getCurrentUser());
  const [status, setStatus] = useState<AuthStatus>(() =>
    getAccessToken() && getCurrentUser() ? 'authenticated' : 'loading',
  );

  useEffect(() => {
    let active = true;
    let settledBySubscription = false;
    const initEpoch = getSessionEpoch();

    const unsubscribe = subscribeSession((session) => {
      settledBySubscription = true;
      setUser(session?.user ?? null);
      setStatus(session ? 'authenticated' : 'unauthenticated');
    });

    void initializeSession().then((session) => {
      if (!active || settledBySubscription || getSessionEpoch() !== initEpoch) {
        return;
      }
      setUser(session?.user ?? null);
      setStatus(session ? 'authenticated' : 'unauthenticated');
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const setSession = useCallback((session: AuthSession) => {
    // Avoid bumping epoch unnecessarily if login/register already installed this exact session.
    if (getAccessToken() === session.accessToken && getCurrentUser()?.id === session.user.id) {
      return;
    }
    setClientSession(session);
  }, []);

  const clearSession = useCallback(() => {
    setClientSession(null);
  }, []);

  const logoutUser = useCallback(async () => {
    await apiLogout();
  }, []);

  const value = useMemo(
    () => ({ user, status, setSession, clearSession, logoutUser }),
    [user, status, setSession, clearSession, logoutUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
