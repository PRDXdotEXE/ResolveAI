import type {
  EvalCaseCategory,
  EvalCategoryMetrics,
  EvalRouteMetrics,
  ModelTier,
} from '@resolveai/shared';
import { average, percentile } from './concurrency.js';

export type AggregateCase = {
  outcome: 'PASSED' | 'FAILED' | 'ERRORED';
  category: EvalCaseCategory;
  retrievalRecall: number | null;
  citationCorrect: boolean;
  keyPointCoverage: number | null;
  refusalCorrect: boolean;
  groundednessScore: number | null;
  relevanceScore: number | null;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  routeTier?: ModelTier | null;
  routeFallback?: boolean;
};

const CATEGORIES: EvalCaseCategory[] = [
  'CORE',
  'PARTIAL',
  'AMBIGUOUS',
  'INJECTION',
  'REFUSAL',
  'BILINGUAL',
];

export function aggregateRunMetrics(results: AggregateCase[]) {
  const scored = results.filter((result) => result.outcome !== 'ERRORED');
  const retrieval = scored
    .map((result) => result.retrievalRecall)
    .filter((value): value is number => value !== null);
  const keyPoints = scored
    .map((result) => result.keyPointCoverage)
    .filter((value): value is number => value !== null);
  const groundedness = scored
    .map((result) => result.groundednessScore)
    .filter((score): score is number => score !== null);
  const relevance = scored
    .map((result) => result.relevanceScore)
    .filter((score): score is number => score !== null);
  const latencies = results.map((result) => result.latencyMs);

  return {
    status: 'COMPLETED' as const,
    totalCases: results.length,
    scoredCases: scored.length,
    passedCases: scored.filter((result) => result.outcome === 'PASSED').length,
    failedCases: scored.filter((result) => result.outcome === 'FAILED').length,
    erroredCases: results.filter((result) => result.outcome === 'ERRORED').length,
    avgGroundedness: average(groundedness),
    avgRelevance: average(relevance),
    retrievalRecall: average(retrieval),
    citationAccuracy: average(scored.map((result) => (result.citationCorrect ? 1 : 0))),
    keyPointCoverage: average(keyPoints),
    refusalAccuracy: average(scored.map((result) => (result.refusalCorrect ? 1 : 0))),
    categoryBreakdown: CATEGORIES.map((category) =>
      categoryMetrics(
        category,
        results.filter((result) => result.category === category),
      ),
    ).filter((row) => row.totalCases > 0),
    routeBreakdown: (['FAST', 'STRONG'] as const)
      .map((tier) =>
        routeMetrics(
          tier,
          results.filter((result) => result.routeTier === tier),
        ),
      )
      .filter((row) => row.totalCases > 0),
    fallbackRate:
      results.length === 0
        ? null
        : results.filter((result) => result.routeFallback).length / results.length,
    avgLatencyMs: average(latencies),
    p95LatencyMs: percentile(latencies, 95),
    totalInputTokens: results.reduce((sum, result) => sum + result.inputTokens, 0),
    totalOutputTokens: results.reduce((sum, result) => sum + result.outputTokens, 0),
    estimatedCostUsd: Number(
      results.reduce((sum, result) => sum + result.estimatedCostUsd, 0).toFixed(8),
    ),
    completedAt: new Date(),
  };
}

function categoryMetrics(
  category: EvalCaseCategory,
  results: AggregateCase[],
): EvalCategoryMetrics {
  const scored = results.filter((result) => result.outcome !== 'ERRORED');
  const retrieval = scored
    .map((result) => result.retrievalRecall)
    .filter((value): value is number => value !== null);
  const keyPoints = scored
    .map((result) => result.keyPointCoverage)
    .filter((value): value is number => value !== null);

  return {
    category,
    totalCases: results.length,
    scoredCases: scored.length,
    passedCases: scored.filter((result) => result.outcome === 'PASSED').length,
    failedCases: scored.filter((result) => result.outcome === 'FAILED').length,
    erroredCases: results.filter((result) => result.outcome === 'ERRORED').length,
    retrievalRecall: average(retrieval),
    citationAccuracy: average(scored.map((result) => (result.citationCorrect ? 1 : 0))),
    keyPointCoverage: average(keyPoints),
    refusalAccuracy: average(scored.map((result) => (result.refusalCorrect ? 1 : 0))),
  };
}

function routeMetrics(tier: ModelTier, results: AggregateCase[]): EvalRouteMetrics {
  const scored = results.filter((result) => result.outcome !== 'ERRORED');
  const retrieval = scored
    .map((result) => result.retrievalRecall)
    .filter((value): value is number => value !== null);
  const keyPoints = scored
    .map((result) => result.keyPointCoverage)
    .filter((value): value is number => value !== null);

  return {
    tier,
    totalCases: results.length,
    scoredCases: scored.length,
    passedCases: scored.filter((result) => result.outcome === 'PASSED').length,
    failedCases: scored.filter((result) => result.outcome === 'FAILED').length,
    erroredCases: results.filter((result) => result.outcome === 'ERRORED').length,
    fallbackCount: results.filter((result) => result.routeFallback).length,
    retrievalRecall: average(retrieval),
    citationAccuracy: average(scored.map((result) => (result.citationCorrect ? 1 : 0))),
    keyPointCoverage: average(keyPoints),
    refusalAccuracy: average(scored.map((result) => (result.refusalCorrect ? 1 : 0))),
    avgLatencyMs: average(results.map((result) => result.latencyMs)),
    estimatedCostUsd: Number(
      results.reduce((sum, result) => sum + result.estimatedCostUsd, 0).toFixed(8),
    ),
  };
}
