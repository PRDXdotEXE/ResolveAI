import type { EvalCaseResult, EvalRunSummary } from '@resolveai/shared';
export { isAgentRole } from './thread-state';

export function passRate(
  run: Pick<EvalRunSummary, 'passedCases' | 'totalCases'>,
): number | null {
  if (run.totalCases <= 0) {
    return null;
  }
  return run.passedCases / run.totalCases;
}

export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return `${Math.round(value * 100)}%`;
}

export function formatScore(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return value.toFixed(2);
}

export function formatLatency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return `${Math.round(value)} ms`;
}

export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  if (value === 0) {
    return '$0.00';
  }
  if (value < 1) {
    return `$${value.toFixed(4)}`;
  }
  return `$${value.toFixed(2)}`;
}

export function behaviorLabel(shouldRefuse: boolean): 'REFUSE' | 'ANSWER' {
  return shouldRefuse ? 'REFUSE' : 'ANSWER';
}

export function kpiCards(run: EvalRunSummary | null): Array<{
  label: string;
  value: string;
}> {
  return [
    { label: 'Pass Rate', value: formatPercent(run ? passRate(run) : null) },
    { label: 'Groundedness', value: formatScore(run?.avgGroundedness) },
    { label: 'Relevance', value: formatScore(run?.avgRelevance) },
    { label: 'Citation Accuracy', value: formatPercent(run?.citationAccuracy) },
    { label: 'Refusal Accuracy', value: formatPercent(run?.refusalAccuracy) },
    { label: 'Avg Latency', value: formatLatency(run?.avgLatencyMs) },
    { label: 'P95 Latency', value: formatLatency(run?.p95LatencyMs) },
    { label: 'Estimated Cost', value: formatUsd(run?.estimatedCostUsd) },
  ];
}

export function resultHeadline(result: EvalCaseResult): string {
  return `${result.caseName} · ${result.passed ? 'Passed' : 'Failed'}`;
}
