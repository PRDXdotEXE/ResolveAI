import type { EvalCaseResult, EvalRunSummary } from '@resolveai/shared';
export { isAgentRole } from './thread-state';

export function passRate(
  run: Pick<EvalRunSummary, 'passedCases' | 'scoredCases' | 'totalCases'>,
): number | null {
  const scored = run.scoredCases ?? run.totalCases;
  if (scored <= 0) {
    return null;
  }
  return run.passedCases / scored;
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
    { label: 'Retrieval Recall', value: formatPercent(run?.retrievalRecall) },
    { label: 'Citation Accuracy', value: formatPercent(run?.citationAccuracy) },
    { label: 'Key-point Coverage', value: formatPercent(run?.keyPointCoverage) },
    { label: 'Refusal Correctness', value: formatPercent(run?.refusalAccuracy) },
    {
      label: 'Errored',
      value: run ? String(run.erroredCases ?? 0) : '—',
    },
    { label: 'Groundedness', value: formatScore(run?.avgGroundedness) },
    { label: 'Relevance', value: formatScore(run?.avgRelevance) },
    { label: 'Avg Latency', value: formatLatency(run?.avgLatencyMs) },
    { label: 'P95 Latency', value: formatLatency(run?.p95LatencyMs) },
    { label: 'Estimated Cost', value: formatUsd(run?.estimatedCostUsd) },
  ];
}

export function resultHeadline(result: EvalCaseResult): string {
  return `${result.caseName} · ${outcomeLabel(result)}`;
}

export function outcomeLabel(result: Pick<EvalCaseResult, 'outcome' | 'passed'>): string {
  if (result.outcome === 'ERRORED') {
    return 'Errored';
  }
  if (result.outcome === 'PASSED' || result.passed) {
    return 'Passed';
  }
  return 'Failed';
}
