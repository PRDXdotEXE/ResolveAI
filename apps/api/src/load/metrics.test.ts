import { describe, expect, it } from 'vitest';
import { formatLoadSummary, percentile, summarizeLoad } from './metrics.js';

describe('percentile', () => {
  it('returns null for an empty sample', () => {
    expect(percentile([], 95)).toBeNull();
  });

  it('uses nearest-rank percentiles on a sorted copy', () => {
    const values = [40, 10, 20, 30, 50];
    expect(percentile(values, 50)).toBe(30);
    expect(percentile(values, 95)).toBe(50);
    expect(percentile(values, 99)).toBe(50);
    expect(percentile([7], 50)).toBe(7);
  });
});

describe('summarizeLoad', () => {
  it('computes error rate, throughput, and latency percentiles', () => {
    const summary = summarizeLoad(
      [
        { ok: true, latencyMs: 10 },
        { ok: true, latencyMs: 20 },
        { ok: false, latencyMs: 30 },
        { ok: true, latencyMs: 40 },
      ],
      2000,
    );

    expect(summary.total).toBe(4);
    expect(summary.successes).toBe(3);
    expect(summary.errors).toBe(1);
    expect(summary.errorRate).toBe(0.25);
    expect(summary.throughputPerSec).toBe(1.5);
    expect(summary.p50).toBe(20);
    expect(summary.p95).toBe(40);
    expect(summary.p99).toBe(40);
  });

  it('returns zeros and null percentiles when no operations ran', () => {
    const summary = summarizeLoad([], 1000);
    expect(summary.total).toBe(0);
    expect(summary.errorRate).toBe(0);
    expect(summary.throughputPerSec).toBe(0);
    expect(summary.p50).toBeNull();
  });
});

describe('formatLoadSummary', () => {
  it('prints a scannable summary table', () => {
    const text = formatLoadSummary(
      summarizeLoad(
        [
          { ok: true, latencyMs: 12 },
          { ok: true, latencyMs: 18 },
        ],
        1000,
      ),
    );

    expect(text).toContain('ResolveAI load test summary');
    expect(text).toContain('Total operations');
    expect(text).toContain('Error rate');
    expect(text).toContain('Throughput');
    expect(text).toContain('p50 latency');
    expect(text).toContain('p95 latency');
    expect(text).toContain('p99 latency');
    expect(text).toContain('2.00 ops/sec');
  });
});
