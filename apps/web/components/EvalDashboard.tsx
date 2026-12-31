'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import type {
  EvalCase,
  EvalCaseCategory,
  EvalCaseResult,
  EvalExpectedBehavior,
  EvalRunDetail,
  EvalRunSummary,
  RouteMode,
} from '@resolveai/shared';
import { api } from '@/lib/api';
import { userFacingError } from '@/lib/errors';
import {
  behaviorLabel,
  formatLatency,
  formatPercent,
  formatScore,
  formatUsd,
  kpiCards,
  outcomeLabel,
  passRate,
} from '@/lib/eval-view';
import { formatDateTime, previewText } from '@/lib/format';
import { useAuth } from './AuthProvider';
import { LearningReplaySection } from './LearningReplaySection';

export function EvalDashboard({ token }: { token: string }) {
  const { user } = useAuth();
  const [cases, setCases] = useState<EvalCase[]>([]);
  const [runs, setRuns] = useState<EvalRunSummary[]>([]);
  const [selectedRun, setSelectedRun] = useState<EvalRunDetail | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [promptVersion, setPromptVersion] = useState('v3-learning');
  const [routeMode, setRouteMode] = useState<RouteMode>('ROUTER');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingCase, setSavingCase] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [question, setQuestion] = useState('');
  const [expectedBehavior, setExpectedBehavior] =
    useState<EvalExpectedBehavior>('ANSWER');
  const [expectedDocTitle, setExpectedDocTitle] = useState('');
  const [expectedKeyPoints, setExpectedKeyPoints] = useState('');
  const [category, setCategory] = useState<EvalCaseCategory>('CORE');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [casePage, runPage] = await Promise.all([
        api.evals.listCases(token),
        api.evals.listRuns(token),
      ]);
      setCases(casePage.cases);
      setRuns(runPage.runs);
      const latest = runPage.runs[0];
      if (latest) {
        const detail = await api.evals.getRun(token, latest.id);
        setSelectedRun(detail.run);
      } else {
        setSelectedRun(null);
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

  const kpis = useMemo(() => kpiCards(selectedRun), [selectedRun]);

  async function handleRun() {
    setRunning(true);
    setError(null);
    try {
      const created = await api.evals.createRun(token, {
        promptVersion: promptVersion.trim() || undefined,
        routeMode,
      });
      setSelectedRun(created.run);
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

  async function handleSelectRun(runId: string) {
    setError(null);
    try {
      const detail = await api.evals.getRun(token, runId);
      setSelectedRun(detail.run);
      setExpandedId(null);
    } catch (caught) {
      setError(userFacingError(caught));
    }
  }

  async function handleCreateCase(event: FormEvent) {
    event.preventDefault();
    setSavingCase(true);
    setError(null);
    try {
      const created = await api.evals.createCase(token, {
        name,
        question,
        expectedBehavior,
        expectedDocTitle: expectedDocTitle.trim() ? expectedDocTitle.trim() : null,
        expectedKeyPoints: expectedKeyPoints
          .split('\n')
          .map((point) => point.trim())
          .filter(Boolean),
        category,
      });
      setCases((current) => [...current, created.case]);
      setName('');
      setQuestion('');
      setExpectedDocTitle('');
      setExpectedKeyPoints('');
      setExpectedBehavior('ANSWER');
      setCategory('CORE');
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setSavingCase(false);
    }
  }

  async function handleDeleteCase(caseId: string) {
    setDeletingId(caseId);
    setError(null);
    try {
      await api.evals.deleteCase(token, caseId);
      setCases((current) => current.filter((item) => item.id !== caseId));
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <h1 className="text-3xl font-semibold">Evals</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[var(--muted)]">
              Run the golden support questions through retrieval and drafting, then
              compare retrieval, citations, key-point coverage, and refusals. Rate-limit
              and infrastructure errors are listed separately and are not counted as
              quality failures.
            </p>
          </div>
          <form
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(event) => {
              event.preventDefault();
              void handleRun();
            }}
          >
            <label className="text-sm">
              <span className="mb-1 block text-[var(--muted)]">Prompt version</span>
              <input
                value={promptVersion}
                onChange={(event) => setPromptVersion(event.target.value)}
                maxLength={80}
                className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)] sm:w-40"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-[var(--muted)]">Route</span>
              <select
                value={routeMode}
                onChange={(event) => setRouteMode(event.target.value as RouteMode)}
                className="h-[42px] w-full rounded-xl border border-[var(--line)] bg-white px-3 text-sm outline-none focus:border-[var(--accent)] sm:w-40"
              >
                <option value="ROUTER">Router</option>
                <option value="FAST">Always fast</option>
                <option value="STRONG">Always strong</option>
              </select>
            </label>
            <button
              type="submit"
              disabled={running || loading}
              className="h-11 rounded-xl bg-[var(--primary-fill)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-60"
            >
              {running ? 'Running evaluation…' : 'Run Evaluations'}
            </button>
          </form>
        </div>
        {running ? (
          <p className="mt-4 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm text-[var(--accent-strong)]">
            Scoring golden cases with retrieval, draft generation, and the LLM judge.
            This can take a minute.
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-xl bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]"
          >
            {error}
          </p>
        ) : null}
      </section>

      <LearningReplaySection token={token} role={user?.role ?? 'AGENT'} />

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {kpis.map((card) => (
          <article
            key={card.label}
            className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-4 shadow-sm"
          >
            <p className="text-xs font-medium tracking-wide text-[var(--muted)] uppercase">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-semibold">{card.value}</p>
          </article>
        ))}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
        <h2 className="text-lg font-semibold">Run history</h2>
        {loading ? (
          <p className="mt-3 text-sm text-[var(--muted)]">Loading eval runs…</p>
        ) : runs.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">
            No evaluation runs yet. Run the suite to capture a baseline.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs tracking-wide text-[var(--muted)] uppercase">
                <tr>
                  <th className="px-2 py-2 font-medium">When</th>
                  <th className="px-2 py-2 font-medium">Prompt</th>
                  <th className="px-2 py-2 font-medium">Status</th>
                  <th className="px-2 py-2 font-medium">Pass rate</th>
                  <th className="px-2 py-2 font-medium">Models</th>
                </tr>
              </thead>
              <tbody>
                {runs.map((run) => (
                  <tr
                    key={run.id}
                    className={`cursor-pointer border-t border-[var(--line)] ${
                      selectedRun?.id === run.id ? 'bg-[var(--accent-soft)]' : ''
                    }`}
                    onClick={() => void handleSelectRun(run.id)}
                  >
                    <td className="px-2 py-2">{formatDateTime(run.createdAt)}</td>
                    <td className="px-2 py-2">{run.promptVersion}</td>
                    <td className="px-2 py-2">{run.status}</td>
                    <td className="px-2 py-2">
                      {formatPercent(passRate(run))}
                      {run.erroredCases > 0 ? ` · ${run.erroredCases} errored` : ''}
                    </td>
                    <td className="px-2 py-2 text-[var(--muted)]">
                      {run.chatModel} / {run.embeddingModel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
        <h2 className="text-lg font-semibold">Per-route breakdown</h2>
        {!selectedRun || selectedRun.routeBreakdown.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">
            Run the suite to compare fast and strong drafts, fallback rate, latency,
            and estimated cost.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <p className="mb-3 text-sm text-[var(--muted)]">
              Mode {selectedRun.routeMode.toLowerCase()}
              {selectedRun.fallbackRate !== null
                ? ` · fallback ${formatPercent(selectedRun.fallbackRate)}`
                : ''}
              {` · avg latency ${formatLatency(selectedRun.avgLatencyMs)}`}
              {` · estimated cost ${formatUsd(selectedRun.estimatedCostUsd)}`}
            </p>
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs tracking-wide text-[var(--muted)] uppercase">
                <tr>
                  <th className="px-2 py-2 font-medium">Tier</th>
                  <th className="px-2 py-2 font-medium">Passed</th>
                  <th className="px-2 py-2 font-medium">Fallback</th>
                  <th className="px-2 py-2 font-medium">Latency</th>
                  <th className="px-2 py-2 font-medium">Cost</th>
                  <th className="px-2 py-2 font-medium">Citations</th>
                  <th className="px-2 py-2 font-medium">Key points</th>
                </tr>
              </thead>
              <tbody>
                {selectedRun.routeBreakdown.map((row) => (
                  <tr key={row.tier} className="border-t border-[var(--line)]">
                    <td className="px-2 py-2 font-medium">{row.tier}</td>
                    <td className="px-2 py-2">
                      {row.passedCases}/{row.scoredCases}
                    </td>
                    <td className="px-2 py-2">{row.fallbackCount}</td>
                    <td className="px-2 py-2">{formatLatency(row.avgLatencyMs)}</td>
                    <td className="px-2 py-2">{formatUsd(row.estimatedCostUsd)}</td>
                    <td className="px-2 py-2">{formatPercent(row.citationAccuracy)}</td>
                    <td className="px-2 py-2">{formatPercent(row.keyPointCoverage)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
        <h2 className="text-lg font-semibold">Per-category breakdown</h2>
        {!selectedRun || selectedRun.categoryBreakdown.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">
            Run the suite to see retrieval, citation, key-point, and refusal scores by
            category.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs tracking-wide text-[var(--muted)] uppercase">
                <tr>
                  <th className="px-2 py-2 font-medium">Category</th>
                  <th className="px-2 py-2 font-medium">Passed</th>
                  <th className="px-2 py-2 font-medium">Errored</th>
                  <th className="px-2 py-2 font-medium">Retrieval</th>
                  <th className="px-2 py-2 font-medium">Citations</th>
                  <th className="px-2 py-2 font-medium">Key points</th>
                  <th className="px-2 py-2 font-medium">Refusals</th>
                </tr>
              </thead>
              <tbody>
                {selectedRun.categoryBreakdown.map((row) => (
                  <tr key={row.category} className="border-t border-[var(--line)]">
                    <td className="px-2 py-2 font-medium">{row.category}</td>
                    <td className="px-2 py-2">
                      {row.passedCases}/{row.scoredCases}
                    </td>
                    <td className="px-2 py-2">{row.erroredCases}</td>
                    <td className="px-2 py-2">{formatPercent(row.retrievalRecall)}</td>
                    <td className="px-2 py-2">{formatPercent(row.citationAccuracy)}</td>
                    <td className="px-2 py-2">{formatPercent(row.keyPointCoverage)}</td>
                    <td className="px-2 py-2">{formatPercent(row.refusalAccuracy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
        <h2 className="text-lg font-semibold">Per-case breakdown</h2>
        {!selectedRun ? (
          <p className="mt-3 text-sm text-[var(--muted)]">
            Select a run to inspect each golden case.
          </p>
        ) : selectedRun.results.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--muted)]">
            This run has no case results yet.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs tracking-wide text-[var(--muted)] uppercase">
                <tr>
                  <th className="px-2 py-2 font-medium">Case</th>
                  <th className="px-2 py-2 font-medium">Expected</th>
                  <th className="px-2 py-2 font-medium">Actual</th>
                  <th className="px-2 py-2 font-medium">Scores</th>
                  <th className="px-2 py-2 font-medium">Latency</th>
                  <th className="px-2 py-2 font-medium">Result</th>
                </tr>
              </thead>
              <tbody>
                {selectedRun.results.map((result) => (
                  <CaseResultRows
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
        )}
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-sm)]">
        <h2 className="text-lg font-semibold">Golden cases</h2>
        <form
          onSubmit={(event) => void handleCreateCase(event)}
          className="mt-4 grid gap-3 md:grid-cols-2"
        >
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            maxLength={200}
            placeholder="Case name"
            className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          />
          <select
            value={expectedBehavior}
            onChange={(event) =>
              setExpectedBehavior(event.target.value as EvalExpectedBehavior)
            }
            className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          >
            <option value="ANSWER">ANSWER</option>
            <option value="REFUSE">REFUSE</option>
          </select>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value as EvalCaseCategory)}
            className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          >
            <option value="CORE">CORE</option>
            <option value="PARTIAL">PARTIAL</option>
            <option value="AMBIGUOUS">AMBIGUOUS</option>
            <option value="INJECTION">INJECTION</option>
            <option value="REFUSAL">REFUSAL</option>
            <option value="BILINGUAL">BILINGUAL</option>
          </select>
          <textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            required
            maxLength={4000}
            placeholder="Customer question"
            className="min-h-24 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)] md:col-span-2"
          />
          <input
            value={expectedDocTitle}
            onChange={(event) => setExpectedDocTitle(event.target.value)}
            maxLength={200}
            placeholder="Expected document title (optional)"
            className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          />
          <textarea
            value={expectedKeyPoints}
            onChange={(event) => setExpectedKeyPoints(event.target.value)}
            placeholder="Expected key points, one per line"
            className="min-h-20 rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
          />
          <button
            type="submit"
            disabled={savingCase}
            className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 md:col-span-2 md:w-fit"
          >
            {savingCase ? 'Saving…' : 'Add golden case'}
          </button>
        </form>

        <div className="mt-4 divide-y divide-[var(--line)]">
          {cases.length === 0 ? (
            <p className="py-4 text-sm text-[var(--muted)]">No golden cases yet.</p>
          ) : (
            cases.map((evalCase) => (
              <article
                key={evalCase.id}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium">{evalCase.name}</h3>
                    <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--accent-strong)]">
                      {evalCase.expectedBehavior}
                    </span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                      {evalCase.category}
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-[var(--muted)]">
                    {previewText(evalCase.question, 160)}
                  </p>
                  {evalCase.expectedDocTitle ? (
                    <p className="mt-1 text-xs text-[var(--muted)]">
                      Expected citation: {evalCase.expectedDocTitle}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteCase(evalCase.id)}
                  disabled={deletingId === evalCase.id}
                  className="rounded-xl border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-semibold disabled:opacity-60"
                >
                  {deletingId === evalCase.id ? 'Deleting…' : 'Delete'}
                </button>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

function CaseResultRows({
  result,
  expanded,
  onToggle,
}: {
  result: EvalCaseResult;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr
        className="cursor-pointer border-t border-[var(--line)] hover:bg-white"
        onClick={onToggle}
      >
        <td className="px-2 py-2 font-medium">{result.caseName}</td>
        <td className="px-2 py-2">{result.expectedBehavior}</td>
        <td className="px-2 py-2">{behaviorLabel(result.shouldRefuse)}</td>
        <td className="px-2 py-2">
          G {formatScore(result.groundednessScore)} · R{' '}
          {formatScore(result.relevanceScore)}
        </td>
        <td className="px-2 py-2">{formatLatency(result.latencyMs)}</td>
        <td className="px-2 py-2">
          <span
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
              result.outcome === 'ERRORED'
                ? 'bg-amber-50 text-amber-800'
                : result.passed
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'bg-rose-50 text-rose-800'
            }`}
          >
            {outcomeLabel(result)}
          </span>
        </td>
      </tr>
      {expanded ? (
        <tr className="border-t border-[var(--line)] bg-white">
          <td colSpan={6} className="px-3 py-4">
            <div className="grid gap-3 text-sm md:grid-cols-2">
              <Detail label="Question" value={result.question} />
              <Detail
                label="Expected vs actual"
                value={`${result.expectedBehavior} → ${behaviorLabel(result.shouldRefuse)}`}
              />
              <Detail label="Generated draft" value={result.draftReply || '—'} />
              <Detail
                label="Citations"
                value={
                  result.citations.length === 0
                    ? 'None'
                    : result.citations
                        .map(
                          (citation) =>
                            `${citation.documentTitle}: ${citation.excerpt}`,
                        )
                        .join('\n')
                }
              />
              <Detail label="Judge reasoning" value={result.judgeReasoning ?? '—'} />
              <Detail
                label="Checks"
                value={`Retrieval ${formatPercent(result.retrievalRecall)} · Citation ${
                  result.citationCorrect ? 'correct' : 'incorrect'
                } · Key points ${formatPercent(result.keyPointCoverage)} · Refusal ${
                  result.refusalCorrect ? 'correct' : 'incorrect'
                } · Cost ${formatUsd(result.estimatedCostUsd)}`}
              />
              {result.error ? (
                <Detail
                  label="Error"
                  value={`${result.errorKind ?? 'INFRA'}: ${result.error}`}
                />
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs font-semibold tracking-wide text-[var(--muted)] uppercase">
        {label}
      </p>
      <p className="mt-1 whitespace-pre-wrap leading-6">{value}</p>
    </div>
  );
}
