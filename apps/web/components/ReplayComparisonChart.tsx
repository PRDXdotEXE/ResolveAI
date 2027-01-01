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
  border: '1px solid #e3e1da',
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
            <CartesianGrid stroke="#e3e1da" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#4f4c46' }} />
            <YAxis domain={[0, 1]} tick={{ fontSize: 12, fill: '#4f4c46' }} />
            <Tooltip contentStyle={tooltipStyle} />
            <Legend />
            <Bar dataKey="baseline" name="Baseline" fill="#1d4e89" />
            <Bar dataKey="learning" name="Learning" fill="#1f7a4d" />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
