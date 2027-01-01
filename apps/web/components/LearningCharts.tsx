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
  border: '1px solid #e3e1da',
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
              <CartesianGrid stroke="#e3e1da" vertical={false} />
              <XAxis dataKey="date" tick={{ fontSize: 12, fill: '#4f4c46' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#4f4c46' }} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend />
              <Bar dataKey="approved" name="Approved" stackId="outcomes" fill="#1f7a4d" />
              <Bar dataKey="edited" name="Edited" stackId="outcomes" fill="#1d4e89" />
              <Bar dataKey="rejected" name="Rejected" stackId="outcomes" fill="#b42318" />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>
      <ChartCard
        title="Top fix categories"
        hint="Why agents edited or rejected a draft. Examples with no fix are omitted."
      >
        {insights.categories.length === 0 ? (
          <EmptyChart>No fix categories in this range.</EmptyChart>
        ) : (
          <ResponsiveContainer width="100%" height={260}>
            <BarChart
              data={insights.categories.map((item) => ({
                ...item,
                category: categoryLabel(item.category),
              }))}
              layout="vertical"
            >
              <CartesianGrid stroke="#e3e1da" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12, fill: '#4f4c46' }} />
              <YAxis
                type="category"
                dataKey="category"
                width={110}
                tick={{ fontSize: 12, fill: '#4f4c46' }}
              />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Count" fill="#1d4e89" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </ChartCard>
    </div>
  );
}

function categoryLabel(category: string): string {
  const labels: Record<string, string> = {
    TONE: 'Tone',
    WRONG_FACT: 'Wrong fact',
    MISSING_INFO: 'Missing info',
    TOO_LONG: 'Too long',
    POLICY: 'Policy',
    FORMATTING: 'Formatting',
    NONE: 'None',
  };
  return labels[category] ?? category;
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
