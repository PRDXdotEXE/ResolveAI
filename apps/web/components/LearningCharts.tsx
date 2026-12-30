'use client';

import type { ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { LearningInsights } from '@resolveai/shared';

const tooltipStyle = {
  border: '1px solid #E2E8F0',
  borderRadius: 8,
  fontSize: 12,
};

export function LearningCharts({ insights }: { insights: LearningInsights }) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <ChartCard
        title="Outcomes over time"
        hint="Each day counts approved, edited, and rejected drafts in the selected range."
      >
        {insights.total === 0 ? (
          <EmptyChart>No reviewed drafts in this range.</EmptyChart>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={insights.daily}>
              <CartesianGrid stroke="#E2E8F0" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#334155' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#334155' }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend />
              <Bar dataKey="approved" name="Approved" stackId="outcomes" fill="#047857" />
              <Bar dataKey="edited" name="Edited" stackId="outcomes" fill="#4338CA" />
              <Bar dataKey="rejected" name="Rejected" stackId="outcomes" fill="#B91C1C" />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>
      <ChartCard
        title="Top fix categories"
        hint="Categories come from labeled edits and rejects. NONE is omitted because it is not a fix."
      >
        {insights.categories.length === 0 ? (
          <EmptyChart>No fix categories in this range.</EmptyChart>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={insights.categories} layout="vertical">
              <CartesianGrid stroke="#E2E8F0" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#334155' }} />
              <YAxis
                type="category"
                dataKey="category"
                width={110}
                tick={{ fontSize: 12, fill: '#334155' }}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Count" fill="#4338CA" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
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
      <h2 className="text-base font-semibold text-[var(--text)]">{title}</h2>
      <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">{hint}</p>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function EmptyChart({ children }: { children: string }) {
  return (
    <div className="grid h-[220px] place-items-center rounded-xl bg-[var(--surface-tertiary)] px-6 text-center text-sm text-[var(--text-secondary)]">
      {children}
    </div>
  );
}
