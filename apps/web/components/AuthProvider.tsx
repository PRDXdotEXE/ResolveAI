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
import type {
  DemoLoginRequest,
  LoginRequest,
  PublicUser,
  RegisterRequest,
} from '@resolveai/shared';
import { api } from '@/lib/api';
import { ensureApiConnection } from '@/lib/api-connection';
import {
  clearStoredToken,
  readStoredToken,
  writeStoredToken,
} from '@/lib/auth-storage';
import { isApiClientError, userFacingError } from '@/lib/errors';

type AuthContextValue = {
  user: PublicUser | null;
  token: string | null;
  loading: boolean;
  login: (input: LoginRequest) => Promise<PublicUser>;
  loginDemo: (input: DemoLoginRequest) => Promise<PublicUser>;
  register: (input: RegisterRequest) => Promise<PublicUser>;
  logout: () => void;
  switchingDemo: boolean;
  switchFromRole: PublicUser['role'] | null;
  beginDemoSwitch: () => void;
  endDemoSwitch: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [switchingDemo, setSwitchingDemo] = useState(false);
  const [switchFromRole, setSwitchFromRole] = useState<PublicUser['role'] | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    void ensureApiConnection();

    async function restoreSession() {
      const stored = readStoredToken();
      if (!stored) {
        if (!cancelled) {
          setLoading(false);
        }
        return;
      }

      try {
        const me = await restoreCurrentUser(stored);
        if (!cancelled) {
          setToken(stored);
          setUser(me.user);
        }
      } catch (error) {
        if (isApiClientError(error) && error.status === 401) {
          clearStoredToken();
        }
        if (!cancelled) {
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const persistSession = useCallback((nextToken: string, nextUser: PublicUser) => {
    writeStoredToken(nextToken);
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const login = useCallback(
    async (input: LoginRequest) => {
      const result = await api.auth.login(input);
      persistSession(result.token, result.user);
      return result.user;
    },
    [persistSession],
  );

  const loginDemo = useCallback(
    async (input: DemoLoginRequest) => {
      const result = await api.auth.demoLogin(input);
      persistSession(result.token, result.user);
      return result.user;
    },
    [persistSession],
  );

  const register = useCallback(
    async (input: RegisterRequest) => {
      const result = await api.auth.register(input);
      persistSession(result.token, result.user);
      return result.user;
    },
    [persistSession],
  );

  const logout = useCallback(() => {
    clearStoredToken();
    setToken(null);
    setUser(null);
    setSwitchingDemo(false);
    setSwitchFromRole(null);
  }, []);

  const beginDemoSwitch = useCallback(() => {
    setSwitchFromRole(user?.role ?? null);
    setSwitchingDemo(true);
  }, [user?.role]);

  const endDemoSwitch = useCallback(() => {
    setSwitchingDemo(false);
    setSwitchFromRole(null);
  }, []);

  const value = useMemo(
    () => ({
      user,
      token,
      loading,
      login,
      loginDemo,
      register,
      logout,
      switchingDemo,
      switchFromRole,
      beginDemoSwitch,
      endDemoSwitch,
    }),
    [
      user,
      token,
      loading,
      login,
      loginDemo,
      register,
      logout,
      switchingDemo,
      switchFromRole,
      beginDemoSwitch,
      endDemoSwitch,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}

export function authErrorMessage(error: unknown): string {
  return userFacingError(error);
}

async function restoreCurrentUser(token: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await api.auth.me(token);
    } catch (error) {
      lastError = error;
      if (isApiClientError(error) && error.status === 401) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000 * (attempt + 1)));
    }
  }
  throw lastError;
}
