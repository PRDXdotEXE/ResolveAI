'use client';

import { useEffect, useState } from 'react';
import type { HealthResponse } from '@resolveai/shared';
import { api } from '@/lib/api';
import { userFacingError } from '@/lib/errors';

const WAKE_AFTER_MS = 1200;
const HEALTH_TIMEOUT_MS = 90_000;
const COLD_START_RETRIES = 6;
const RETRY_BACKOFF_MS = [800, 1600, 3200, 5000, 8000];

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error('The API is taking longer than usual to respond.'));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (caught: unknown) => {
        window.clearTimeout(timer);
        reject(caught);
      },
    );
  });
}

function useHealthStatus() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [waking, setWaking] = useState(false);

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

      const attempts = coldStart ? COLD_START_RETRIES : 1;
      let lastError: unknown;
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        try {
          const next = await withTimeout(api.health.get(), HEALTH_TIMEOUT_MS);
          if (!cancelled) {
            window.clearTimeout(wakeTimer);
            setHealth(next);
            setError(null);
            setWaking(false);
            setLoading(false);
          }
          return;
        } catch (caught) {
          lastError = caught;
          if (attempt < attempts - 1) {
            if (!cancelled) {
              setWaking(true);
            }
            await delay(RETRY_BACKOFF_MS[attempt] ?? 3200);
          }
        }
      }

      if (!cancelled) {
        window.clearTimeout(wakeTimer);
        setHealth(null);
        setError(userFacingError(lastError));
        setWaking(false);
        setLoading(false);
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
  }, []);

  return { health, error, loading, waking };
}

export function HealthBadge({ tone = 'app' }: { tone?: 'app' | 'marketing' }) {
  const { health, loading, waking } = useHealthStatus();
  const apiUp = health?.status === 'ok';
  const marketing = tone === 'marketing';
  const pending = loading || waking;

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
      {waking
        ? 'Waking API…'
        : loading
          ? 'Checking API'
          : apiUp
            ? 'API live'
            : 'API offline'}
    </span>
  );
}

export function HealthCard({ tone = 'app' }: { tone?: 'app' | 'marketing' }) {
  const { health, error, loading, waking } = useHealthStatus();
  const apiUp = health?.status === 'ok';
  const dbUp = health?.db === 'up';
  const pgvector = health?.pgvector === true;
  const marketing = tone === 'marketing';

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
      {loading || waking ? (
        <p
          className={`mt-4 text-sm ${marketing ? 'text-[var(--marketing-muted)]' : 'text-[var(--text-secondary)]'}`}
        >
          {waking ? 'Waking API…' : 'Checking `/health`…'}
        </p>
      ) : error ? (
        <p className="mt-4 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
          {error}
        </p>
      ) : (
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <StatusTile
            label="API"
            ok={apiUp}
            detail={health?.status ?? 'unknown'}
            tone={tone}
          />
          <StatusTile
            label="Postgres"
            ok={dbUp}
            detail={health?.db ?? 'unknown'}
            tone={tone}
          />
          <StatusTile
            label="pgvector"
            ok={pgvector}
            detail={pgvector ? 'enabled' : 'missing'}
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
