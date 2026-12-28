'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import type { Conversation, EvalRunSummary } from '@resolveai/shared';
import { api } from '@/lib/api';
import {
  conversationStatusBreakdown,
  evalSeries,
  type EvalPoint,
  type StatusSlice,
} from '@/lib/analytics-view';
import { userFacingError } from '@/lib/errors';
import { listAllConversations } from '@/lib/list-all';

const AnalyticsCharts = dynamic(
  () => import('./AnalyticsCharts').then((mod) => mod.AnalyticsCharts),
  {
    ssr: false,
    loading: () => (
      <p className="text-sm text-[var(--text-secondary)]">Loading charts…</p>
    ),
  },
);

export function AnalyticsDashboard({ token }: { token: string }) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [runs, setRuns] = useState<EvalRunSummary[]>([]);
  const [complete, setComplete] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [conversationPage, runPage] = await Promise.all([
          listAllConversations(token),
          api.evals.listRuns(token),
        ]);
        if (cancelled) {
          return;
        }
        setConversations(conversationPage.conversations);
        setComplete(conversationPage.complete);
        setRuns(runPage.runs);
      } catch (caught) {
        if (!cancelled) {
          setError(userFacingError(caught));
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  const statuses: StatusSlice[] = conversationStatusBreakdown(conversations);
  const series: EvalPoint[] = evalSeries(runs);

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header>
        <p className="text-xs font-semibold tracking-[0.14em] text-[var(--primary)] uppercase">
          Intelligence
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">Analytics</h1>
        <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
          Figures come from conversations and evaluation runs already stored by the API.
          Empty charts mean that data has not been recorded yet.
        </p>
      </header>
      {error ? (
        <p className="rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
          {error}
        </p>
      ) : null}
      {loading ? (
        <p className="text-sm text-[var(--text-secondary)]">Loading analytics…</p>
      ) : (
        <AnalyticsCharts
          statuses={statuses}
          series={series}
          statusComplete={complete}
        />
      )}
    </div>
  );
}
