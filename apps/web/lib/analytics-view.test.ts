import { describe, expect, it } from 'vitest';
import type { Conversation, EvalRunSummary } from '@resolveai/shared';
import { conversationStatusBreakdown, evalSeries } from './analytics-view';

const run = (id: string, createdAt: string, passed: number): EvalRunSummary => ({
  id,
  promptVersion: id,
  chatModel: 'gemini-3.5-flash-lite',
  embeddingModel: 'gemini-embedding-001',
  routeMode: 'ROUTER',
  status: 'COMPLETED',
  totalCases: 4,
  scoredCases: 4,
  passedCases: passed,
  failedCases: 4 - passed,
  erroredCases: 0,
  avgGroundedness: 0.8,
  avgRelevance: 0.7,
  retrievalRecall: 1,
  citationAccuracy: 1,
  keyPointCoverage: 1,
  refusalAccuracy: 1,
  categoryBreakdown: [],
  routeBreakdown: [],
  fallbackRate: null,
  avgLatencyMs: 100,
  p95LatencyMs: 200,
  totalInputTokens: 10,
  totalOutputTokens: 5,
  estimatedCostUsd: 0.01,
  createdById: 'agent',
  createdAt,
  completedAt: createdAt,
});

describe('analytics view', () => {
  it('counts open and resolved conversations without inventing a third status', () => {
    const conversations: Conversation[] = [
      {
        id: 'a',
        customerId: 'c',
        assignedAgentId: null,
        subject: 'One',
        status: 'OPEN',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'b',
        customerId: 'c',
        assignedAgentId: null,
        subject: 'Two',
        status: 'RESOLVED',
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
    ];
    expect(conversationStatusBreakdown(conversations)).toEqual([
      { name: 'Open', value: 1 },
      { name: 'Resolved', value: 1 },
    ]);
    expect(conversationStatusBreakdown([])).toEqual([
      { name: 'Open', value: 0 },
      { name: 'Resolved', value: 0 },
    ]);
  });

  it('orders evaluation runs by time and keeps failed cases as a remainder', () => {
    const series = evalSeries([
      run('later', '2026-12-02T00:00:00.000Z', 3),
      run('earlier', '2026-12-01T00:00:00.000Z', 1),
    ]);
    expect(series.map((point) => point.label)).toEqual(['earlier', 'later']);
    expect(series[0]).toMatchObject({ passRate: 0.25, passed: 1, failed: 3 });
    expect(evalSeries([])).toEqual([]);
  });
});
