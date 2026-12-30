import type { Conversation, EvalRunSummary } from '@resolveai/shared';
import { passRate } from './eval-view';

export type StatusSlice = {
  name: 'Open' | 'Resolved';
  value: number;
};

export type EvalPoint = {
  id: string;
  label: string;
  passRate: number | null;
  groundedness: number | null;
  relevance: number | null;
  citationAccuracy: number | null;
  refusalAccuracy: number | null;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  estimatedCostUsd: number;
  passed: number;
  failed: number;
  status: EvalRunSummary['status'];
};

export function conversationStatusBreakdown(
  conversations: Conversation[],
): StatusSlice[] {
  return [
    {
      name: 'Open',
      value: conversations.filter((item) => item.status === 'OPEN').length,
    },
    {
      name: 'Resolved',
      value: conversations.filter((item) => item.status === 'RESOLVED').length,
    },
  ];
}

export function evalSeries(runs: EvalRunSummary[]): EvalPoint[] {
  return [...runs]
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt))
    .map((run, index) => ({
      id: run.id,
      label: run.promptVersion || `Run ${index + 1}`,
      passRate: passRate(run),
      groundedness: run.avgGroundedness,
      relevance: run.avgRelevance,
      citationAccuracy: run.citationAccuracy,
      refusalAccuracy: run.refusalAccuracy,
      avgLatencyMs: run.avgLatencyMs,
      p95LatencyMs: run.p95LatencyMs,
      estimatedCostUsd: run.estimatedCostUsd,
      passed: run.passedCases,
      failed: Math.max(0, (run.scoredCases ?? run.totalCases) - run.passedCases),
      status: run.status,
    }));
}
