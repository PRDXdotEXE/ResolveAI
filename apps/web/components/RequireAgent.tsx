'use client';

import { useState, type ReactNode } from 'react';
import { AuthPanel } from './AuthPanel';
import { useAuth } from './AuthProvider';
import { userFacingError } from '@/lib/errors';
import { isAgentRole } from '@/lib/thread-state';

export function RequireAgent({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: (token: string) => ReactNode;
}) {
  const { user, token, loading, loginDemo, switchingDemo } = useAuth();
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function switchToDemoAgent() {
    setSwitching(true);
    setError(null);
    try {
      await loginDemo({ role: 'AGENT' });
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setSwitching(false);
    }
  }

  if (loading) {
    return (
      <main className="grid min-h-[50vh] place-items-center text-sm text-[var(--text-secondary)]">
        Checking your session…
      </main>
    );
  }

  if (switchingDemo) {
    return (
      <main className="grid min-h-[50vh] place-items-center text-sm text-[var(--text-secondary)]">
        Switching…
      </main>
    );
  }

  if (!user || !token) {
    return (
      <main className="px-4 py-10">
        <AuthPanel title={title} subtitle={subtitle} />
      </main>
    );
  }

  if (!isAgentRole(user.role)) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <section className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-[var(--shadow-sm)]">
          <h1 className="text-2xl font-semibold">{title}</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
            This workspace is limited to agents and admins. You are signed in as a
            customer. Switch to the demo agent to continue.
          </p>
          {error ? (
            <p className="mt-3 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void switchToDemoAgent()}
            disabled={switching}
            className="mt-4 h-10 rounded-md bg-[var(--primary-fill)] px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {switching ? 'Switching…' : 'Sign in as Demo Agent'}
          </button>
        </section>
      </main>
    );
  }

  return <>{children(token)}</>;
}
