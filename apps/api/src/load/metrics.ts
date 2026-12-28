export type LatencySample = {
  ok: boolean;
  latencyMs: number;
};

export type LoadSummary = {
  total: number;
  successes: number;
  errors: number;
  errorRate: number;
  durationMs: number;
  throughputPerSec: number;
  p50: number | null;
  p95: number | null;
  p99: number | null;
};

export function percentile(values: number[], percentileRank: number): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((percentileRank / 100) * sorted.length) - 1),
  );
  return sorted[index] ?? null;
}

export function summarizeLoad(
  samples: LatencySample[],
  durationMs: number,
): LoadSummary {
  const total = samples.length;
  const successes = samples.filter((sample) => sample.ok).length;
  const errors = total - successes;
  const latencies = samples.map((sample) => sample.latencyMs);
  const safeDuration = Math.max(durationMs, 1);

  return {
    total,
    successes,
    errors,
    errorRate: total === 0 ? 0 : errors / total,
    durationMs,
    throughputPerSec: successes / (safeDuration / 1000),
    p50: percentile(latencies, 50),
    p95: percentile(latencies, 95),
    p99: percentile(latencies, 99),
  };
}

export function formatLoadSummary(summary: LoadSummary): string {
  const rows: Array<[string, string]> = [
    ['Total operations', String(summary.total)],
    ['Successes', String(summary.successes)],
    ['Errors', String(summary.errors)],
    ['Error rate', `${(summary.errorRate * 100).toFixed(2)}%`],
    ['Duration', `${summary.durationMs} ms`],
    ['Throughput', `${summary.throughputPerSec.toFixed(2)} ops/sec`],
    ['p50 latency', formatMs(summary.p50)],
    ['p95 latency', formatMs(summary.p95)],
    ['p99 latency', formatMs(summary.p99)],
  ];

  const width = Math.max(...rows.map(([label]) => label.length));
  const lines = [
    'ResolveAI load test summary',
    '-'.repeat(width + 18),
    ...rows.map(([label, value]) => `${label.padEnd(width)}  ${value}`),
  ];
  return lines.join('\n');
}

function formatMs(value: number | null): string {
  return value === null ? 'n/a' : `${value.toFixed(1)} ms`;
}
