'use client';

import { useState } from 'react';
import { AuthPanel } from '@/components/AuthPanel';
import { useAuth } from '@/components/AuthProvider';
import { EvalDashboard } from '@/components/EvalDashboard';
import { userFacingError } from '@/lib/errors';
import { isAgentRole } from '@/lib/thread-state';

export default function EvalsPage() {
  const { user, token, loading, loginDemo } = useAuth();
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
      <main className="grid min-h-[50vh] place-items-center text-sm text-[var(--muted)]">
        Checking your session…
      </main>
    );
  }

  if (!user || !token) {
    return (
      <main className="px-4 py-10">
        <AuthPanel
          title="Evals"
          subtitle="Sign in as the demo agent to run golden-case evaluations against the live RAG pipeline."
        />
      </main>
    );
  }

  if (!isAgentRole(user.role)) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <section className="rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-6">
          <h1 className="text-2xl font-semibold">Evals</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            Evaluation runs are limited to agents and admins. You are signed in as a
            customer. Switch to the demo agent to score the golden dataset.
          </p>
          {error ? (
            <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void switchToDemoAgent()}
            disabled={switching}
            className="mt-4 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {switching ? 'Switching…' : 'Sign in as Demo Agent'}
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <EvalDashboard token={token} />
    </main>
  );
}
