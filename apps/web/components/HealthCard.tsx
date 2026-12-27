'use client';

import { useEffect, useState } from 'react';
import type { HealthResponse } from '@resolveai/shared';
import { api } from '@/lib/api';
import { userFacingError } from '@/lib/errors';

function useHealthStatus() {
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const next = await api.health.get();
        if (!cancelled) {
          setHealth(next);
          setError(null);
        }
      } catch (caught) {
        if (!cancelled) {
          setHealth(null);
          setError(userFacingError(caught));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();
    const timer = window.setInterval(() => {
      void load();
    }, 15_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  return { health, error, loading };
}

export function HealthBadge() {
  const { health, loading } = useHealthStatus();
  const apiUp = health?.status === 'ok';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${
        loading
          ? 'bg-stone-50 text-stone-600 ring-stone-200'
          : apiUp
            ? 'bg-emerald-50 text-emerald-800 ring-emerald-200'
            : 'bg-rose-50 text-rose-800 ring-rose-200'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          loading ? 'bg-stone-400' : apiUp ? 'bg-emerald-500' : 'bg-rose-500'
        }`}
      />
      {loading ? 'Checking API' : apiUp ? 'API live' : 'API offline'}
    </span>
  );
}

export function HealthCard() {
  const { health, error, loading } = useHealthStatus();
  const apiUp = health?.status === 'ok';
  const dbUp = health?.db === 'up';
  const pgvector = health?.pgvector === true;

  return (
    <section className="rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Live API status</h2>
        <HealthBadge />
      </div>
      {loading ? (
        <p className="mt-4 text-sm text-[var(--muted)]">Checking `/health`…</p>
      ) : error ? (
        <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </p>
      ) : (
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          <StatusTile label="API" ok={apiUp} detail={health?.status ?? 'unknown'} />
          <StatusTile label="Postgres" ok={dbUp} detail={health?.db ?? 'unknown'} />
          <StatusTile
            label="pgvector"
            ok={pgvector}
            detail={pgvector ? 'enabled' : 'missing'}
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
    <div className="rounded-2xl border border-[var(--line)] bg-white px-4 py-3">
      <dt className="text-xs font-medium tracking-wide text-[var(--muted)] uppercase">
        {label}
      </dt>
      <dd className="mt-1 flex items-center gap-2 text-sm font-semibold">
        <span className={`h-2 w-2 rounded-full ${ok ? 'bg-emerald-500' : 'bg-rose-500'}`} />
        {detail}
      </dd>
    </div>
  );
}
