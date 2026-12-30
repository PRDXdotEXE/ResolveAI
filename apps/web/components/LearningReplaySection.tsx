'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useState } from 'react';
import type { ReplayRunDetail, ReplayRunSummary, UserRole } from '@resolveai/shared';
import { api } from '@/lib/api';
import { userFacingError } from '@/lib/errors';
import { formatLatency, formatPercent, formatScore, formatUsd } from '@/lib/eval-view';
import { formatDateTime, previewText } from '@/lib/format';
import { WordDiff } from './WordDiff';

const ReplayComparisonChart = dynamic(
  () => import('./ReplayComparisonChart').then((mod) => mod.ReplayComparisonChart),
  { ssr: false },
);

export function LearningReplaySection({
  token,
  role,
}: {
  token: string;
  role: UserRole;
}) {
  const [runs, setRuns] = useState<ReplayRunSummary[]>([]);
  const [selected, setSelected] = useState<ReplayRunDetail | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const canRun = role === 'ADMIN';

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const page = await api.evals.listReplayRuns(token);
      setRuns(page.runs);
      const latest = page.runs[0];
      if (latest) {
        const detail = await api.evals.getReplayRun(token, latest.id);
        setSelected(detail.run);
      } else {
        setSelected(null);
      }
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  async function handleRun() {
    setRunning(true);
    setError(null);
    try {
      const created = await api.evals.createReplayRun(token, { limit: 20 });
      setSelected(created.run);
      setRuns((current) => [
        created.run,
        ...current.filter((run) => run.id !== created.run.id),
      ]);
      setExpandedId(null);
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setRunning(false);
    }
  }

  async function handleSelect(runId: string) {
    setError(null);
    try {
      const detail = await api.evals.getReplayRun(token, runId);
      setSelected(detail.run);
      setExpandedId(null);
    } catch (caught) {
      setError(userFacingError(caught));
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <p className="text-sm font-medium tracking-[0.18em] text-[var(--accent)] uppercase">
            Learning proof
          </p>
          <h2 className="mt-1 text-2xl font-semibold">Learning replay</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">
            Replay held-out approved and edited replies twice: once with learning off
            and the previous prompt, and once with leave-one-out learning. The primary
            score is how much an agent would still have to edit to reach the human
            reply.
          </p>
        </div>
        {canRun ? (
          <button
            type="button"
            onClick={() => void handleRun()}
            disabled={running || loading}
            className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {running ? 'Running replay…' : 'Run learning replay'}
          </button>
        ) : (
          <p className="text-sm text-[var(--muted)]">
            An admin can start a replay run. Agents can read the latest results.
          </p>
        )}
      </div>

      {running ? (
        <p className="mt-4 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--accent-strong)]">
          Regenerating each held-out reply with learning off and on. This can take a
          minute.
        </p>
      ) : null}
      {error ? (
        <p className="mt-4 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800" role="alert">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="mt-4 text-sm text-[var(--muted)]">Loading replay runs…</p>
      ) : !selected ? (
        <p className="mt-4 text-sm text-[var(--muted)]">
          No learning replay yet. An admin can run one against stored reply examples.
        </p>
      ) : (
        <div className="mt-5 space-y-5">
          {selected.offlineDemo ? (
            <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-950">
              Offline demo run. These numbers come from the fake AI runtime, not Gemini.
            </p>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              label="Edit reduction"
              value={headlineEditReduction(selected.editReductionPct)}
            />
            <Kpi
              label="Cases improved"
              value={formatPercent(selected.improvedShare)}
            />
            <Kpi
              label="Mean change, baseline → learning"
              value={`${formatScore(selected.meanBaselineChange)} → ${formatScore(selected.meanLearningChange)}`}
            />
            <Kpi
              label="Groundedness guardrail"
              value={
                selected.groundingRegressed
                  ? 'Grounding dropped'
                  : selected.groundingRegressed === false
                    ? 'Grounding held'
                    : '—'
              }
            />
          </div>

          <p className="text-sm leading-6 text-[var(--muted)]">
            Mean change is the average character-level distance from each generated
            draft to the human reply. Median baseline {formatScore(selected.medianBaselineChange)}
            , median learning {formatScore(selected.medianLearningChange)}. Groundedness
            delta {formatScore(selected.groundednessDelta)}. Latency delta{' '}
            {formatLatency(selected.latencyDeltaMs)}. Token delta{' '}
            {selected.tokenDelta ?? '—'}. Cost delta {formatUsd(selected.costDeltaUsd)}.
          </p>

          <ReplayComparisonChart run={selected} />

          {runs.length > 1 ? (
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="text-xs tracking-wide text-[var(--muted)] uppercase">
                  <tr>
                    <th className="px-2 py-2 font-medium">When</th>
                    <th className="px-2 py-2 font-medium">Cases</th>
                    <th className="px-2 py-2 font-medium">Edit reduction</th>
                    <th className="px-2 py-2 font-medium">Runtime</th>
                  </tr>
                </thead>
                <tbody>
                  {runs.map((run) => (
                    <tr
                      key={run.id}
                      className={`cursor-pointer border-t border-[var(--line)] ${
                        selected.id === run.id ? 'bg-[var(--accent-soft)]' : ''
                      }`}
                      onClick={() => void handleSelect(run.id)}
                    >
                      <td className="px-2 py-2">{formatDateTime(run.createdAt)}</td>
                      <td className="px-2 py-2">{run.totalCases}</td>
                      <td className="px-2 py-2">{formatPercent(run.editReductionPct)}</td>
                      <td className="px-2 py-2">
                        {run.offlineDemo ? 'Offline demo run' : run.chatModel}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs tracking-wide text-[var(--muted)] uppercase">
                <tr>
                  <th className="px-2 py-2 font-medium">Question</th>
                  <th className="px-2 py-2 font-medium">Baseline change</th>
                  <th className="px-2 py-2 font-medium">Learning change</th>
                  <th className="px-2 py-2 font-medium">Improved</th>
                  <th className="px-2 py-2 font-medium">Grounded</th>
                </tr>
              </thead>
              <tbody>
                {selected.results.map((result) => (
                  <ReplayCaseRows
                    key={result.id}
                    result={result}
                    expanded={expandedId === result.id}
                    onToggle={() =>
                      setExpandedId((current) =>
                        current === result.id ? null : result.id,
                      )
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

function ReplayCaseRows({
  result,
  expanded,
  onToggle,
}: {
  result: ReplayRunDetail['results'][number];
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        className="cursor-pointer border-t border-[var(--line)] hover:bg-white"
        onClick={onToggle}
      >
        <td className="px-2 py-2">{previewText(result.question, 80)}</td>
        <td className="px-2 py-2">{formatScore(result.baselineChangeRatio)}</td>
        <td className="px-2 py-2">{formatScore(result.learningChangeRatio)}</td>
        <td className="px-2 py-2">{result.improved ? 'Yes' : 'No'}</td>
        <td className="px-2 py-2">
          {result.baselineGrounded ? 'B' : '—'} / {result.learningGrounded ? 'L' : '—'}
        </td>
      </tr>
      {expanded ? (
        <tr className="border-t border-[var(--line)] bg-white">
          <td colSpan={5} className="px-3 py-4">
            <div className="grid gap-4 text-sm lg:grid-cols-3">
              <DiffBlock
                label="Baseline draft vs human reply"
                before={result.baselineDraft}
                after={result.humanReply}
              />
              <DiffBlock
                label="Learning draft vs human reply"
                before={result.learningDraft}
                after={result.humanReply}
              />
              <div>
                <p className="text-xs font-semibold tracking-wide text-[var(--muted)] uppercase">
                  Human reply
                </p>
                <p className="mt-1 whitespace-pre-wrap leading-6">{result.humanReply}</p>
                <p className="mt-3 text-xs text-[var(--muted)]">
                  Learned from {result.learnedFromIds.length}{' '}
                  {result.learnedFromIds.length === 1 ? 'other reply' : 'other replies'}.
                  Similarity{' '}
                  {formatScore(result.baselineSimilarity)} →{' '}
                  {formatScore(result.learningSimilarity)}.
                </p>
                {result.error ? (
                  <p className="mt-2 text-sm text-rose-800">{result.error}</p>
                ) : null}
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function DiffBlock({
  label,
  before,
  after,
}: {
  label: string;
  before: string;
  after: string;
}) {
  return (
    <div>
      <p className="text-xs font-semibold tracking-wide text-[var(--muted)] uppercase">
        {label}
      </p>
      <div className="mt-1">
        <WordDiff before={before} after={after} />
      </div>
    </div>
  );
}

function Kpi({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm">
      <p className="text-xs font-medium tracking-wide text-[var(--muted)] uppercase">
        {label}
      </p>
      <p className="mt-2 text-lg font-semibold">{value}</p>
    </article>
  );
}

export function headlineEditReduction(value: number | null): string {
  if (value === null || Number.isNaN(value)) {
    return '—';
  }
  const pct = Math.round(Math.abs(value) * 100);
  if (pct === 0) {
    return 'Agents would edit the same amount with learning';
  }
  if (value > 0) {
    return `Agents would edit ${pct}% less with learning`;
  }
  return `Agents would edit ${pct}% more with learning`;
}
