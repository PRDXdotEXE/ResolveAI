'use client';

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
import type { ReplayRunDetail } from '@resolveai/shared';

const tooltipStyle = {
  border: '1px solid #E2E8F0',
  borderRadius: 8,
  fontSize: 12,
};

export function ReplayComparisonChart({ run }: { run: ReplayRunDetail }) {
  const data = run.results.map((result, index) => ({
    name: `Case ${index + 1}`,
    baseline: Number(result.baselineChangeRatio.toFixed(3)),
    learning: Number(result.learningChangeRatio.toFixed(3)),
  }));

  if (data.length === 0) {
    return (
      <p className="text-sm text-[var(--muted)]">This replay run has no case results.</p>
    );
  }

  return (
    <div>
      <h3 className="text-sm font-semibold">Baseline vs learning change</h3>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Lower bars mean the draft was closer to the human reply.
      </p>
      <div className="mt-3 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data}>
            <CartesianGrid stroke="#E2E8F0" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#334155' }} />
            <YAxis domain={[0, 1]} tick={{ fontSize: 12, fill: '#334155' }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend />
            <Bar dataKey="baseline" name="Baseline" fill="#4338CA" />
            <Bar dataKey="learning" name="Learning" fill="#047857" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
