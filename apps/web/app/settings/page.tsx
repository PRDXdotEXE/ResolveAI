'use client';

import { useEffect, useState } from 'react';
import type { EvalRunSummary } from '@resolveai/shared';
import { useAuth } from '@/components/AuthProvider';
import { Avatar } from '@/components/Avatar';
import { HealthCard } from '@/components/HealthCard';
import { RequireAgent } from '@/components/RequireAgent';
import { RoleBadge } from '@/components/StatusBadge';
import { api } from '@/lib/api';
import { getApiBaseUrl } from '@/lib/config';
import { userFacingError } from '@/lib/errors';
import { formatDateTime } from '@/lib/format';

export default function SettingsPage() {
  return (
    <RequireAgent
      title="Settings"
      subtitle="Sign in as the demo agent to see the signed-in profile, API health, and the model reported by the latest evaluation."
    >
      {(token) => <SettingsWorkspace token={token} />}
    </RequireAgent>
  );
}

function SettingsWorkspace({ token }: { token: string }) {
  const { user } = useAuth();
  const [run, setRun] = useState<EvalRunSummary | null>(null);
  const [runState, setRunState] = useState<'loading' | 'empty' | 'ready' | 'error'>(
    'loading',
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const page = await api.evals.listRuns(token);
        if (cancelled) {
          return;
        }
        setRun(page.runs[0] ?? null);
        setRunState(page.runs.length === 0 ? 'empty' : 'ready');
      } catch (caught) {
        if (!cancelled) {
          setRunState('error');
          setError(userFacingError(caught));
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (!user) {
    return null;
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header>
        <p className="text-xs font-semibold tracking-[0.14em] text-[var(--primary)] uppercase">
          Management
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm leading-6 text-[var(--text-secondary)]">
          Profile, live API health, and the model names recorded on evaluation runs.
          ResolveAI does not expose a separate team or model-config endpoint.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
        <h2 className="text-base font-semibold">Signed-in profile</h2>
        <div className="mt-4 flex items-center gap-3">
          <Avatar label={user.name} size={44} />
          <div>
            <p className="font-semibold">{user.name}</p>
            <p className="text-sm text-[var(--text-secondary)]">{user.email}</p>
            <div className="mt-2">
              <RoleBadge role={user.role} />
            </div>
          </div>
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <Fact label="User id" value={user.id} mono />
          <Fact label="Member since" value={formatDateTime(user.createdAt)} />
        </dl>
      </section>

      <section
        id="team"
        className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]"
      >
        <h2 className="text-base font-semibold">Team</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
          The API authenticates one user at a time and does not list teammates. The only
          member this screen can show is the person signed in now.
        </p>
        <div className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface-tertiary)] px-4 py-3">
          <p className="text-sm font-semibold">{user.name}</p>
          <p className="text-sm text-[var(--text-secondary)]">{user.email}</p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">{user.role}</p>
        </div>
      </section>

      <HealthCard />

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
        <h2 className="text-base font-semibold">Model status</h2>
        <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
          `/health` reports the database and pgvector. Chat and embedding model names
          are stored on evaluation runs, so they appear here only after a run exists.
        </p>
        {runState === 'loading' ? (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">
            Checking evaluation runs…
          </p>
        ) : null}
        {runState === 'error' ? (
          <p className="mt-3 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
            {error}
          </p>
        ) : null}
        {runState === 'empty' ? (
          <p className="mt-3 text-sm text-[var(--text-secondary)]">
            No evaluation run is stored yet, so this workspace has not reported a chat
            or embedding model.
          </p>
        ) : null}
        {runState === 'ready' && run ? (
          <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
            <Fact label="Chat model" value={run.chatModel} mono />
            <Fact label="Embedding model" value={run.embeddingModel} mono />
            <Fact label="Prompt version" value={run.promptVersion} mono />
            <Fact
              label="Latest run"
              value={`${run.status} · ${formatDateTime(run.createdAt)}`}
            />
          </dl>
        ) : null}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
        <h2 className="text-base font-semibold">Workspace</h2>
        <dl className="mt-4 grid gap-3 text-sm">
          <Fact label="API origin" value={getApiBaseUrl()} mono />
          <Fact
            label="Who can review drafts"
            value="Agents and admins. Customers can message, not approve."
          />
          <Fact
            label="What this screen will not invent"
            value="No fake seats, billing plan, or model switch. Those are not in the API."
          />
        </dl>
      </section>
    </div>
  );
}

function Fact({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div>
      <dt className="text-[11px] font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
        {label}
      </dt>
      <dd className={`mt-1 break-all ${mono ? 'font-mono text-xs' : ''}`}>{value}</dd>
    </div>
  );
}
