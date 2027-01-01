'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useState } from 'react';
import type {
  LearningInsights,
  LearningRange,
  ReplyExample,
  ReplyExampleCategory,
  ReplyExampleOutcome,
  UserRole,
} from '@resolveai/shared';
import { api } from '@/lib/api';
import { userFacingError } from '@/lib/errors';
import { WordDiff } from './WordDiff';

const LearningCharts = dynamic(
  () => import('./LearningCharts').then((mod) => mod.LearningCharts),
  {
    ssr: false,
    loading: () => (
      <p className="text-sm text-[var(--text-secondary)]">Loading charts…</p>
    ),
  },
);

const RANGES: Array<{ id: LearningRange; label: string }> = [
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: 'all', label: 'All time' },
];

export function LearningDashboard({
  token,
  role,
}: {
  token: string;
  role: UserRole;
}) {
  const [range, setRange] = useState<LearningRange>('30d');
  const [insights, setInsights] = useState<LearningInsights | null>(null);
  const [examples, setExamples] = useState<ReplyExample[]>([]);
  const [outcome, setOutcome] = useState<ReplyExampleOutcome | ''>('');
  const [category, setCategory] = useState<ReplyExampleCategory | ''>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [insightPage, examplePage] = await Promise.all([
          api.learning.insights(token, range),
          api.learning.examples(token, {
            limit: 20,
            outcome: outcome || undefined,
            category: category || undefined,
          }),
        ]);
        if (cancelled) {
          return;
        }
        setInsights(insightPage.insights);
        setExamples(examplePage.examples);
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
  }, [token, range, outcome, category]);

  const kpis = useMemo(() => {
    if (!insights) {
      return [];
    }
    return [
      {
        label: 'Approval rate',
        value: formatPercent(insights.rates.approval),
        hint: `${insights.outcomes.approved} approved`,
      },
      {
        label: 'Edit rate',
        value: formatPercent(insights.rates.edit),
        hint: `${insights.outcomes.edited} edited`,
      },
      {
        label: 'Reject rate',
        value: formatPercent(insights.rates.reject),
        hint: `${insights.outcomes.rejected} rejected`,
      },
      {
        label: 'Avg change on edits',
        value:
          insights.avgEditChangeRatio === null
            ? '—'
            : formatPercent(insights.avgEditChangeRatio),
        hint: 'How much edited replies moved from the draft',
      },
    ];
  }, [insights]);

  async function toggleActive(example: ReplyExample) {
    if (role !== 'ADMIN') {
      return;
    }
    setTogglingId(example.id);
    setError(null);
    try {
      const result = await api.learning.updateExample(token, example.id, {
        active: !example.active,
      });
      setExamples((current) =>
        current.map((row) => (row.id === result.example.id ? result.example : row)),
      );
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setTogglingId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Learning</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
            What agents change after they review a draft. Approved replies can later
            guide writing style. Facts still come from the knowledge base.
          </p>
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Time range">
          {RANGES.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={range === item.id}
              onClick={() => setRange(item.id)}
              className={`h-9 rounded-md px-3 text-sm font-semibold ${
                range === item.id
                  ? 'bg-[var(--primary-fill)] text-white'
                  : 'bg-white text-[var(--text-secondary)] ring-1 ring-[var(--border)]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {error ? (
        <p className="rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="text-sm text-[var(--text-secondary)]">Loading learning data…</p>
      ) : insights ? (
        <>
          {insights.total === 0 ? (
            <p className="rounded-2xl border border-[var(--border)] bg-white p-4 text-sm text-[var(--text-secondary)]">
              No labeled examples in this range yet. Review a draft in the inbox to
              start the dashboard.
            </p>
          ) : null}

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {kpis.map((kpi) => (
              <article
                key={kpi.label}
                className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[var(--shadow-sm)]"
              >
                <p className="text-xs font-semibold text-[var(--text-secondary)]">
                  {kpi.label}
                </p>
                <p className="mt-2 text-2xl font-semibold text-[var(--text)]">{kpi.value}</p>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">{kpi.hint}</p>
              </article>
            ))}
          </section>

          <RoutingBreakdown routing={insights.routing} />

          <LearningCharts insights={insights} />

          <div className="grid gap-4 lg:grid-cols-2">
            <InsightList
              title="Top lessons"
              empty="No lessons recorded in this range."
              items={insights.lessons.map((item) => ({
                label: item.lesson,
                count: item.count,
              }))}
            />
            <InsightList
              title="Top reject reasons"
              empty="No reject reasons recorded in this range."
              items={insights.rejectReasons.map((item) => ({
                label: item.reason,
                count: item.count,
              }))}
            />
          </div>

          <section className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[var(--shadow-sm)]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-base font-semibold">Before and after</h2>
                <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                  Compare the original draft with the reply that was sent. Added words
                  are green. Removed words are red.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Outcome
                  <select
                    value={outcome}
                    onChange={(event) =>
                      setOutcome(event.target.value as ReplyExampleOutcome | '')
                    }
                    className="mt-1 block h-9 rounded-md border border-[var(--border)] bg-white px-2 text-sm text-[var(--text)]"
                  >
                    <option value="">All</option>
                    <option value="APPROVED">Approved</option>
                    <option value="EDITED">Edited</option>
                    <option value="REJECTED">Rejected</option>
                  </select>
                </label>
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  Category
                  <select
                    value={category}
                    onChange={(event) =>
                      setCategory(event.target.value as ReplyExampleCategory | '')
                    }
                    className="mt-1 block h-9 rounded-md border border-[var(--border)] bg-white px-2 text-sm text-[var(--text)]"
                  >
                    <option value="">All</option>
                    <option value="TONE">Tone</option>
                    <option value="WRONG_FACT">Wrong fact</option>
                    <option value="MISSING_INFO">Missing info</option>
                    <option value="TOO_LONG">Too long</option>
                    <option value="POLICY">Policy</option>
                    <option value="FORMATTING">Formatting</option>
                    <option value="NONE">None</option>
                  </select>
                </label>
              </div>
            </div>

            {examples.length === 0 ? (
              <p className="mt-4 text-sm text-[var(--text-secondary)]">
                No examples match these filters.
              </p>
            ) : (
              <ul className="mt-4 space-y-3">
                {examples.map((example) => (
                  <li
                    key={example.id}
                    className="rounded-xl border border-[var(--border)] p-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[var(--surface-secondary)] px-2 py-0.5 text-xs font-semibold text-[var(--text)]">
                        {outcomeLabel(example.outcome)}
                      </span>
                      <span className="rounded-full bg-[var(--primary-light)] px-2 py-0.5 text-xs font-semibold text-[var(--primary-hover)]">
                        {categoryLabel(example.category)}
                      </span>
                      {role === 'ADMIN' ? (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={example.active}
                          aria-label={`${example.active ? 'Deactivate' : 'Activate'} example`}
                          disabled={togglingId === example.id}
                          onClick={() => void toggleActive(example)}
                          className="ml-auto h-8 rounded-md border border-[var(--border)] px-2 text-xs font-semibold text-[var(--text)]"
                        >
                          {example.active ? 'Active' : 'Inactive'}
                        </button>
                      ) : null}
                    </div>
                    <p className="mt-2 text-xs text-[var(--text-secondary)]">
                      Customer: {example.customerMessage}
                    </p>
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <div>
                        <p className="text-xs font-semibold text-[var(--text-secondary)]">
                          Original draft
                        </p>
                        <p className="mt-1 text-sm leading-6 text-[var(--text)]">
                          {example.originalDraft}
                        </p>
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-[var(--text-secondary)]">
                          Sent reply
                        </p>
                        <p className="mt-1 text-sm leading-6 text-[var(--text)]">
                          {example.sentReply ?? 'Nothing was sent.'}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3">
                      <p className="text-xs font-semibold text-[var(--text-secondary)]">
                        Word diff
                      </p>
                      <div className="mt-1">
                        <WordDiff
                          before={example.originalDraft}
                          after={example.sentReply}
                        />
                      </div>
                    </div>
                    {example.lesson ? (
                      <p className="mt-2 text-sm text-[var(--text)]">
                        Lesson: {example.lesson}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}

function RoutingBreakdown({
  routing,
}: {
  routing: LearningInsights['routing'];
}) {
  const routed = routing.fastCount + routing.strongCount;
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[var(--shadow-sm)]">
      <h2 className="text-base font-semibold">Draft routing</h2>
      <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
        Share of generated drafts sent to the fast or strong model, how often the
        other model was tried after a failure, and average draft latency.
      </p>
      {routed === 0 ? (
        <p className="mt-3 text-sm text-[var(--text-secondary)]">
          No routed drafts in this range yet. Generate a draft in the inbox to
          populate these figures.
        </p>
      ) : (
        <dl className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <RoutingStat
            label="Fast model"
            value={formatPercent(routing.fastShare)}
            hint={`${routing.fastCount} drafts`}
          />
          <RoutingStat
            label="Strong model"
            value={formatPercent(routing.strongShare)}
            hint={`${routing.strongCount} drafts`}
          />
          <RoutingStat
            label="Fallback rate"
            value={formatPercent(routing.fallbackRate)}
            hint={`${routing.fallbackCount} drafts retried on the other model`}
          />
          <RoutingStat
            label="Avg latency"
            value={
              routing.avgLatencyMs === null
                ? '—'
                : `${Math.round(routing.avgLatencyMs)} ms`
            }
            hint={
              routing.avgFastLatencyMs !== null || routing.avgStrongLatencyMs !== null
                ? `Fast ${formatMs(routing.avgFastLatencyMs)} · Strong ${formatMs(routing.avgStrongLatencyMs)}`
                : 'Across routed drafts'
            }
          />
        </dl>
      )}
    </section>
  );
}

function RoutingStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-2">
      <dt className="text-xs font-semibold text-[var(--text-secondary)]">{label}</dt>
      <dd className="mt-1 text-lg font-semibold text-[var(--text)]">{value}</dd>
      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{hint}</p>
    </div>
  );
}

function formatMs(value: number | null): string {
  return value === null ? '—' : `${Math.round(value)} ms`;
}

function InsightList({
  title,
  empty,
  items,
}: {
  title: string;
  empty: string;
  items: Array<{ label: string; count: number }>;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[var(--shadow-sm)]">
      <h2 className="text-base font-semibold">{title}</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--text-secondary)]">{empty}</p>
      ) : (
        <ol className="mt-3 space-y-2">
          {items.map((item) => (
            <li
              key={item.label}
              className="flex items-start justify-between gap-3 text-sm text-[var(--text)]"
            >
              <span>{item.label}</span>
              <span className="shrink-0 font-semibold">{item.count}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function formatPercent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function outcomeLabel(outcome: ReplyExampleOutcome): string {
  if (outcome === 'APPROVED') return 'Approved';
  if (outcome === 'EDITED') return 'Edited';
  return 'Rejected';
}

function categoryLabel(category: ReplyExampleCategory): string {
  const labels: Record<ReplyExampleCategory, string> = {
    TONE: 'Tone',
    WRONG_FACT: 'Wrong fact',
    MISSING_INFO: 'Missing info',
    TOO_LONG: 'Too long',
    POLICY: 'Policy',
    FORMATTING: 'Formatting',
    NONE: 'None',
  };
  return labels[category];
}
