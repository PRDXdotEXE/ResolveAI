'use client';

import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { EvalPoint, StatusSlice } from '@/lib/analytics-view';

const tooltipStyle = {
  border: '1px solid #e3e1da',
  borderRadius: 8,
  fontSize: 12,
};

export function AnalyticsCharts({
  statuses,
  series,
  statusComplete,
}: {
  statuses: StatusSlice[];
  series: EvalPoint[];
  statusComplete: boolean;
}) {
  const statusTotal = statuses.reduce((sum, item) => sum + item.value, 0);
  const completed = series.filter((point) => point.status === 'COMPLETED');

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <ChartCard
        title="Conversation status"
        hint={
          statusComplete
            ? 'Open and resolved conversations in this workspace.'
            : 'Counted from the conversations loaded so far. Later pages were not loaded.'
        }
      >
        {statusTotal === 0 ? (
          <EmptyChart>No conversations yet.</EmptyChart>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <PieChart>
              <Pie
                data={statuses}
                dataKey="value"
                nameKey="name"
                innerRadius={58}
                outerRadius={88}
              >
                <Cell fill="#1d4e89" />
                <Cell fill="#1f7a4d" />
              </Pie>
              <Tooltip contentStyle={tooltipStyle} />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      <ChartCard
        title="Pass and fail"
        hint="Taken from each evaluation run summary. Empty until a run exists."
      >
        {completed.length === 0 ? (
          <EmptyChart>No completed evaluation runs yet.</EmptyChart>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={completed}>
              <CartesianGrid stroke="#e3e1da" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#4f4c46' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#4f4c46' }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend />
              <Bar
                dataKey="passed"
                name="Passed"
                fill="#1f7a4d"
                radius={[4, 4, 0, 0]}
              />
              <Bar
                dataKey="failed"
                name="Failed"
                fill="#b42318"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      <ChartCard
        title="Quality across runs"
        hint="Pass rate, groundedness, and relevance from recorded run summaries."
      >
        {completed.length === 0 ? (
          <EmptyChart>
            <>
              Run evaluations to plot quality.{' '}
              <a href="/evals" className="font-semibold text-[var(--primary)]">
                Open Evaluations
              </a>
            </>
          </EmptyChart>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={completed}>
              <CartesianGrid stroke="#e3e1da" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#4f4c46' }} />
              <YAxis
                domain={[0, 1]}
                tick={{ fontSize: 12, fill: '#4f4c46' }}
                tickFormatter={(value: number) => `${Math.round(value * 100)}%`}
              />
              <Tooltip
                contentStyle={tooltipStyle}
                formatter={(value) =>
                  typeof value === 'number' ? `${Math.round(value * 100)}%` : '—'
                }
              />
              <Legend />
              <Line
                type="monotone"
                dataKey="passRate"
                name="Pass rate"
                stroke="#1d4e89"
                strokeWidth={2}
                dot
              />
              <Line
                type="monotone"
                dataKey="groundedness"
                name="Groundedness"
                stroke="#4f4c46"
                strokeWidth={2}
                dot
              />
              <Line
                type="monotone"
                dataKey="relevance"
                name="Relevance"
                stroke="#163a66"
                strokeWidth={2}
                dot
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </ChartCard>

      <ChartCard
        title="Latency and cost"
        hint="Average latency, p95 latency, and estimated cost per run."
      >
        {completed.length === 0 ? (
          <EmptyChart>Latency and cost appear after a completed run.</EmptyChart>
        ) : (
          <div className="grid gap-4">
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={completed}>
                <CartesianGrid stroke="#e3e1da" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#4f4c46' }} />
                <YAxis tick={{ fontSize: 12, fill: '#4f4c46' }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Legend />
                <Bar
                  dataKey="avgLatencyMs"
                  name="Avg ms"
                  fill="#1d4e89"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="p95LatencyMs"
                  name="P95 ms"
                  fill="#4f4c46"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
            <ResponsiveContainer width="100%" height={160}>
              <BarChart data={completed}>
                <CartesianGrid stroke="#e3e1da" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#4f4c46' }} />
                <YAxis tick={{ fontSize: 12, fill: '#4f4c46' }} />
                <Tooltip contentStyle={tooltipStyle} />
                <Bar
                  dataKey="estimatedCostUsd"
                  name="Estimated USD"
                  fill="#163a66"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </ChartCard>
    </div>
  );
}

function ChartCard({
  title,
  hint,
  children,
}: {
  title: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[var(--shadow-sm)]">
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{hint}</p>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function EmptyChart({ children }: { children: ReactNode }) {
  return (
    <div className="grid h-[220px] place-items-center rounded-xl bg-[var(--surface-tertiary)] px-6 text-center text-sm text-[var(--text-secondary)]">
      {children}
    </div>
  );
}
