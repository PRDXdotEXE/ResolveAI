export type EvalThresholds = {
  minPassRate: number;
  minRetrievalRecall: number;
  minCitationAccuracy: number;
  minKeyPointCoverage: number;
  minRefusalAccuracy: number;
  maxErroredRate: number;
};

// Deterministic fake-runtime CI gate. Live Gemini runs are reported, not gated here.
export const CI_EVAL_THRESHOLDS: EvalThresholds = {
  minPassRate: 0.9,
  minRetrievalRecall: 0.9,
  minCitationAccuracy: 0.9,
  minKeyPointCoverage: 0.9,
  minRefusalAccuracy: 0.95,
  maxErroredRate: 0,
};

export type ThresholdCheck = {
  ok: boolean;
  failures: string[];
};

export function checkEvalThresholds(
  metrics: {
    scoredCases: number;
    passedCases: number;
    totalCases: number;
    erroredCases: number;
    retrievalRecall: number | null;
    citationAccuracy: number | null;
    keyPointCoverage: number | null;
    refusalAccuracy: number | null;
  },
  thresholds: EvalThresholds = CI_EVAL_THRESHOLDS,
): ThresholdCheck {
  const failures: string[] = [];
  const passRate =
    metrics.scoredCases > 0 ? metrics.passedCases / metrics.scoredCases : 0;
  const erroredRate =
    metrics.totalCases > 0 ? metrics.erroredCases / metrics.totalCases : 0;

  if (passRate < thresholds.minPassRate) {
    failures.push(
      `pass rate ${passRate.toFixed(3)} is below ${thresholds.minPassRate}`,
    );
  }
  if ((metrics.retrievalRecall ?? 0) < thresholds.minRetrievalRecall) {
    failures.push(
      `retrieval recall ${metrics.retrievalRecall ?? 0} is below ${thresholds.minRetrievalRecall}`,
    );
  }
  if ((metrics.citationAccuracy ?? 0) < thresholds.minCitationAccuracy) {
    failures.push(
      `citation accuracy ${metrics.citationAccuracy ?? 0} is below ${thresholds.minCitationAccuracy}`,
    );
  }
  if ((metrics.keyPointCoverage ?? 0) < thresholds.minKeyPointCoverage) {
    failures.push(
      `key-point coverage ${metrics.keyPointCoverage ?? 0} is below ${thresholds.minKeyPointCoverage}`,
    );
  }
  if ((metrics.refusalAccuracy ?? 0) < thresholds.minRefusalAccuracy) {
    failures.push(
      `refusal accuracy ${metrics.refusalAccuracy ?? 0} is below ${thresholds.minRefusalAccuracy}`,
    );
  }
  if (erroredRate > thresholds.maxErroredRate) {
    failures.push(
      `errored rate ${erroredRate.toFixed(3)} is above ${thresholds.maxErroredRate}`,
    );
  }

  return { ok: failures.length === 0, failures };
}
