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

export function HealthBadge({ tone = 'app' }: { tone?: 'app' | 'marketing' }) {
  const { health, loading, waking, timedOut } = useHealthStatus();
  const apiUp = health?.status === 'ok';
  const marketing = tone === 'marketing';
  const pending = (loading || waking) && !timedOut;

  const palette = pending
    ? marketing
      ? 'bg-white/5 text-[var(--marketing-muted)] ring-[var(--marketing-border)]'
      : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] ring-[var(--border)]'
    : apiUp
      ? marketing
        ? 'bg-emerald-400/10 text-emerald-200 ring-emerald-400/30'
        : 'bg-[var(--success-bg)] text-[#047857] ring-[#A7F3D0]'
      : marketing
        ? 'bg-rose-400/10 text-rose-200 ring-rose-400/30'
        : 'bg-[var(--danger-bg)] text-[#B91C1C] ring-[#FECACA]';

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

export function HealthCard({ tone = 'app' }: { tone?: 'app' | 'marketing' }) {
  const { health, error, loading, waking, timedOut, retry } = useHealthStatus();
  const apiUp = health?.status === 'ok';
  const marketing = tone === 'marketing';
  const pending = (loading || waking) && !timedOut;

  return (
    <section
      className={
        marketing
          ? 'rounded-2xl border border-[var(--marketing-border)] bg-[var(--marketing-surface)] p-5 shadow-[var(--shadow-card)]'
          : 'rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]'
      }
    >
      <div className="flex items-center justify-between gap-3">
        <h2
          className={`text-lg font-semibold ${marketing ? 'text-[var(--marketing-text)]' : ''}`}
        >
          Live API status
        </h2>
        <HealthBadge tone={tone} />
      </div>
      {pending ? (
        <p
          className={`mt-4 text-sm ${marketing ? 'text-[var(--marketing-muted)]' : 'text-[var(--text-secondary)]'}`}
        >
          Connecting…
        </p>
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
            tone={tone}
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
  tone,
}: {
  label: string;
  ok: boolean;
  detail: string;
  tone: 'app' | 'marketing';
}) {
  const marketing = tone === 'marketing';
  return (
    <div
      className={
        marketing
          ? 'rounded-xl border border-[var(--marketing-border)] bg-[var(--marketing-elevated)] px-4 py-3'
          : 'rounded-xl border border-[var(--border)] bg-[var(--surface-tertiary)] px-4 py-3'
      }
    >
      <dt
        className={`text-xs font-medium tracking-wide uppercase ${
          marketing ? 'text-[var(--marketing-muted)]' : 'text-[var(--text-secondary)]'
        }`}
      >
        {label}
      </dt>
      <dd
        className={`mt-1 flex items-center gap-2 text-sm font-semibold ${
          marketing ? 'text-[var(--marketing-text)]' : 'text-[var(--text)]'
        }`}
      >
        <span
          className={`h-2 w-2 rounded-full ${ok ? 'bg-[var(--success)]' : 'bg-[var(--danger)]'}`}
          aria-hidden
        />
        {detail}
      </dd>
    </div>
  );
}
