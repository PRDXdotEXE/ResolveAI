import { describe, expect, it } from 'vitest';
import type { EvalRunSummary } from '@resolveai/shared';
import {
  behaviorLabel,
  formatLatency,
  formatPercent,
  formatUsd,
  isAgentRole,
  kpiCards,
  passRate,
} from './eval-view';

const run: EvalRunSummary = {
  id: 'run_1',
  promptVersion: 'v2',
  chatModel: 'gemini-3.5-flash-lite',
  embeddingModel: 'gemini-embedding-001',
  routeMode: 'ROUTER',
  status: 'COMPLETED',
  totalCases: 10,
  scoredCases: 10,
  passedCases: 8,
  failedCases: 2,
  erroredCases: 0,
  avgGroundedness: 0.91,
  avgRelevance: 0.87,
  retrievalRecall: 0.9,
  citationAccuracy: 0.9,
  keyPointCoverage: 0.85,
  refusalAccuracy: 1,
  categoryBreakdown: [],
  routeBreakdown: [],
  fallbackRate: null,
  avgLatencyMs: 420,
  p95LatencyMs: 810,
  totalInputTokens: 1200,
  totalOutputTokens: 400,
  estimatedCostUsd: 0.0123,
  createdById: 'agent_1',
  createdAt: '2026-12-28T10:00:00.000Z',
  completedAt: '2026-12-28T10:01:00.000Z',
};

describe('eval view helpers', () => {
  it('guards the eval tab to agents and admins', () => {
    expect(isAgentRole('AGENT')).toBe(true);
    expect(isAgentRole('ADMIN')).toBe(true);
    expect(isAgentRole('CUSTOMER')).toBe(false);
  });

  it('formats KPI cards for a completed run', () => {
    expect(passRate(run)).toBe(0.8);
    expect(formatPercent(0.8)).toBe('80%');
    expect(formatLatency(420.4)).toBe('420 ms');
    expect(formatUsd(0.0123)).toBe('$0.0123');
    expect(behaviorLabel(true)).toBe('REFUSE');
    expect(kpiCards(run).map((card) => card.label)).toEqual([
      'Pass Rate',
      'Retrieval Recall',
      'Citation Accuracy',
      'Key-point Coverage',
      'Refusal Correctness',
      'Errored',
      'Groundedness',
      'Relevance',
      'Avg Latency',
      'P95 Latency',
      'Estimated Cost',
    ]);
    expect(kpiCards(run)[0]?.value).toBe('80%');
  });

  it('shows placeholders when no run is selected', () => {
    expect(kpiCards(null).every((card) => card.value === '—')).toBe(true);
  });

  it('excludes errored cases from the pass rate', () => {
    expect(
      passRate({
        passedCases: 8,
        scoredCases: 8,
        totalCases: 10,
      }),
    ).toBe(1);
  });
});
