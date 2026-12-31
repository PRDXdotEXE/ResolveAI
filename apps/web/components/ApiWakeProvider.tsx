'use client';

import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import {
  ensureApiConnection,
  getApiConnectionState,
  retryApiConnection,
  subscribeApiConnection,
  type ApiConnectionState,
} from '@/lib/api-connection';

const ApiWakeContext = createContext<{
  state: ApiConnectionState;
  retry: () => void;
} | null>(null);

export function ApiWakeProvider({ children }: { children: ReactNode }) {
  const state = useSyncExternalStore(
    subscribeApiConnection,
    getApiConnectionState,
    (): ApiConnectionState => 'waking',
  );

  useEffect(() => {
    void ensureApiConnection();
  }, []);

  return (
    <ApiWakeContext.Provider
      value={{
        state,
        retry: () => {
          void retryApiConnection();
        },
      }}
    >
      {children}
    </ApiWakeContext.Provider>
  );
}

export function useApiWake(): {
  state: ApiConnectionState;
  retry: () => void;
} {
  const context = useContext(ApiWakeContext);
  if (!context) {
    throw new Error('useApiWake must be used within ApiWakeProvider');
  }
  return context;
}
