'use client';

import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { usePathname } from 'next/navigation';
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
      <ConnectingBanner />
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

function ConnectingBanner() {
  const { state, retry } = useApiWake();
  const pathname = usePathname();
  const marketing = pathname === '/';

  if (state === 'connected') {
    return null;
  }

  const timedOut = state === 'timed_out';

  return (
    <div
      role="status"
      aria-live="polite"
      className={
        marketing
          ? 'border-b border-[var(--marketing-border)] bg-[var(--marketing-surface)] px-4 py-3 text-sm text-[var(--marketing-text)]'
          : 'border-b border-[var(--border)] bg-[var(--warning-bg)] px-4 py-3 text-sm text-[var(--text)]'
      }
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
        <p>
          {timedOut
            ? 'The API did not respond in time. Retry to connect again.'
            : 'Connecting…'}
        </p>
        {timedOut ? (
          <button
            type="button"
            onClick={retry}
            className={
              marketing
                ? 'inline-flex h-11 items-center rounded-md bg-[var(--primary-fill)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]'
                : 'inline-flex h-11 items-center rounded-md bg-[var(--primary-fill)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]'
            }
          >
            Retry
          </button>
        ) : (
          <p
            className={
              marketing
                ? 'text-[var(--marketing-muted)]'
                : 'text-[var(--text-secondary)]'
            }
          >
            The free-tier API may be waking. This can take up to two minutes.
          </p>
        )}
      </div>
    </div>
  );
}
