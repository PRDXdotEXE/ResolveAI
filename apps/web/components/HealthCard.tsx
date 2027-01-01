'use client';

import { useEffect, useState } from 'react';
import type { HealthResponse } from '@resolveai/shared';
import { api } from '@/lib/api';
import { retryApiConnection } from '@/lib/api-connection';
import { userFacingError } from '@/lib/errors';

const WAKE_AFTER_MS = 800;

function useHealthStatus() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [waking, setWaking] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let wakeTimer: number | undefined;

    async function load(coldStart: boolean) {
      if (coldStart) {
        wakeTimer = window.setTimeout(() => {
          if (!cancelled) {
            setWaking(true);
          }
        }, WAKE_AFTER_MS);
      }

      try {
        const next = await api.health.get();
        if (!cancelled) {
          window.clearTimeout(wakeTimer);
          setHealth(next);
          setError(null);
          setWaking(false);
          setTimedOut(false);
          setLoading(false);
        }
      } catch (caught) {
        if (!cancelled) {
          window.clearTimeout(wakeTimer);
          setHealth(null);
          setError(userFacingError(caught));
          setWaking(false);
          setTimedOut(true);
          setLoading(false);
        }
      }
    }

    void load(true);
    const timer = window.setInterval(() => {
      void load(false);
    }, 15_000);
    return () => {
      cancelled = true;
      window.clearTimeout(wakeTimer);
      window.clearInterval(timer);
    };
  }, [attempt]);

  return {
    health,
    error,
    loading,
    waking,
    timedOut,
    retry: () => {
      setLoading(true);
      setTimedOut(false);
      setError(null);
      void retryApiConnection();
      setAttempt((current) => current + 1);
    },
  };
}

export function HealthBadge() {
  const { health, loading, waking, timedOut } = useHealthStatus();
  const apiUp = health?.status === 'ok';
  const pending = (loading || waking) && !timedOut;

  const palette = pending
    ? 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] ring-[var(--border)]'
    : apiUp
      ? 'bg-[var(--success-bg)] text-[#1f7a4d] ring-[#b7dcc6]'
      : 'bg-[var(--danger-bg)] text-[#b42318] ring-[#f0c2be]';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${palette}`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          pending
            ? 'bg-[var(--text-muted)]'
            : apiUp
              ? 'bg-[var(--success)]'
              : 'bg-[var(--danger)]'
        }`}
      />
      {pending
        ? 'Connecting…'
        : apiUp
          ? 'API live'
          : 'API offline'}
    </span>
  );
}

export function HealthCard() {
  const { health, error, loading, waking, timedOut, retry } = useHealthStatus();
  const apiUp = health?.status === 'ok';
  const pending = (loading || waking) && !timedOut;

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Live API status</h2>
        <HealthBadge />
      </div>
      {pending ? (
        <p className="mt-4 text-sm text-[var(--text-secondary)]">Connecting…</p>
      ) : error || timedOut ? (
        <div className="mt-4 space-y-3">
          <p className="rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
            {error ?? 'The API did not respond in time. Retry to connect again.'}
          </p>
          <button
            type="button"
            onClick={retry}
            className="inline-flex h-11 items-center rounded-md bg-[var(--primary-fill)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]"
          >
            Retry
          </button>
        </div>
      ) : (
        <dl className="mt-4 grid gap-3 sm:grid-cols-1">
          <StatusTile
            label="API"
            ok={apiUp}
            detail={health?.status ?? 'unknown'}
          />
        </dl>
      )}
    </section>
  );
}

function StatusTile({
  label,
  ok,
  detail,
}: {
  label: string;
  ok: boolean;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-tertiary)] px-4 py-3">
      <dt className="text-xs font-medium text-[var(--text-secondary)]">{label}</dt>
      <dd className="mt-1 flex items-center gap-2 text-sm font-semibold text-[var(--text)]">
        <span
          className={`h-2 w-2 rounded-full ${ok ? 'bg-[var(--success)]' : 'bg-[var(--danger)]'}`}
          aria-hidden
        />
        {detail}
      </dd>
    </div>
  );
}
