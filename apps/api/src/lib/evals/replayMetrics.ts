import {
  GROUNDING_REGRESSION_MARGIN,
  type ReplayCaseResult,
} from '@resolveai/shared';
import { average } from './concurrency.js';
import { summarizeEdit } from '../rag/editDiff.js';

/**
 * Replay metrics, defined before any run:
 *
 * changeRatio(draft, humanReply)
 *   Existing editDiff value: min(1, levenshtein(draft, humanReply) / max(len(draft), len(humanReply), 1)).
 *   0 means the generated draft already matches the human reply. 1 means the strings
 *   are completely different. Lower is better. This is "how much would an agent still
 *   have to edit?" It is character-level, so a meaning-preserving rewrite can score
 *   high and a long near-copy with one wrong policy word can score low.
 *
 * mean / median change
 *   Arithmetic mean and median of per-case changeRatio for one arm.
 *
 * editReductionPct
 *   (meanBaselineChange - meanLearningChange) / meanBaselineChange when the baseline
 *   mean is greater than 0; otherwise 0. Positive means learning drafts were closer
 *   to the human replies. The headline "Agents would edit X% less with learning"
 *   uses this relative reduction. A negative value means learning drafts were farther
 *   from the human replies. This is not a customer-satisfaction score.
 *
 * improvedShare
 *   Share of cases where learningChangeRatio < baselineChangeRatio. Ties are not
 *   improvements.
 *
 * groundednessDelta
 *   mean(learning groundedness) - mean(baseline groundedness). Null scores are
 *   dropped from the mean.
 *
 * groundingRegressed
 *   True when groundednessDelta < -GROUNDING_REGRESSION_MARGIN (0.05) or when
 *   learning citation accuracy is lower than baseline citation accuracy. Learning
 *   cannot be declared a win if it dropped grounding.
 *
 * latencyDeltaMs / tokenDelta / costDeltaUsd
 *   Learning arm minus baseline arm. Positive means learning cost more time,
 *   tokens, or estimated dollars.
 *
 * A learning win requires editReductionPct > 0 and groundingRegressed === false.
 * Offline fake-runtime numbers prove the pipeline, not Gemini quality.
 */

export type ReplayArmScore = {
  draft: string;
  changeRatio: number;
  grounded: boolean;
  groundedness: number | null;
  citationCorrect: boolean;
  similarity: number | null;
  latencyMs: number;
  tokens: number;
  costUsd: number;
};

export type ReplayAggregate = {
  meanBaselineChange: number | null;
  meanLearningChange: number | null;
  medianBaselineChange: number | null;
  medianLearningChange: number | null;
  improvedShare: number | null;
  editReductionPct: number | null;
  baselineGroundedness: number | null;
  learningGroundedness: number | null;
  groundednessDelta: number | null;
  groundingRegressed: boolean | null;
  baselineCitationAccuracy: number | null;
  learningCitationAccuracy: number | null;
  latencyDeltaMs: number | null;
  tokenDelta: number | null;
  costDeltaUsd: number | null;
  estimatedCostUsd: number;
};

export function changeRatioAgainstHuman(draft: string, humanReply: string): number {
  return summarizeEdit(draft, humanReply).changeRatio;
}

export function didLearningImprove(
  baselineChangeRatio: number,
  learningChangeRatio: number,
): boolean {
  return learningChangeRatio < baselineChangeRatio;
}

export function editReductionPct(
  meanBaselineChange: number | null,
  meanLearningChange: number | null,
): number | null {
  if (meanBaselineChange === null || meanLearningChange === null) {
    return null;
  }
  if (meanBaselineChange <= 0) {
    return 0;
  }
  return (meanBaselineChange - meanLearningChange) / meanBaselineChange;
}

export function median(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? null;
  }
  const left = sorted[mid - 1];
  const right = sorted[mid];
  if (left === undefined || right === undefined) {
    return null;
  }
  return (left + right) / 2;
}

export function didGroundingRegress(input: {
  groundednessDelta: number | null;
  baselineCitationAccuracy: number | null;
  learningCitationAccuracy: number | null;
}): boolean {
  if (
    input.groundednessDelta !== null &&
    input.groundednessDelta < -GROUNDING_REGRESSION_MARGIN
  ) {
    return true;
  }
  if (
    input.baselineCitationAccuracy !== null &&
    input.learningCitationAccuracy !== null &&
    input.learningCitationAccuracy < input.baselineCitationAccuracy
  ) {
    return true;
  }
  return false;
}

export function aggregateReplayResults(
  results: Array<
    Pick<
      ReplayCaseResult,
      | 'baselineChangeRatio'
      | 'learningChangeRatio'
      | 'improved'
      | 'baselineGroundedness'
      | 'learningGroundedness'
      | 'baselineCitationCorrect'
      | 'learningCitationCorrect'
      | 'baselineLatencyMs'
      | 'learningLatencyMs'
      | 'baselineTokens'
      | 'learningTokens'
      | 'baselineCostUsd'
      | 'learningCostUsd'
    >
  >,
): ReplayAggregate {
  const baselineChanges = results.map((result) => result.baselineChangeRatio);
  const learningChanges = results.map((result) => result.learningChangeRatio);
  const meanBaselineChange = average(baselineChanges);
  const meanLearningChange = average(learningChanges);
  const baselineGroundedness = average(
    results
      .map((result) => result.baselineGroundedness)
      .filter((score): score is number => score !== null),
  );
  const learningGroundedness = average(
    results
      .map((result) => result.learningGroundedness)
      .filter((score): score is number => score !== null),
  );
  const groundednessDelta =
    baselineGroundedness === null || learningGroundedness === null
      ? null
      : learningGroundedness - baselineGroundedness;
  const baselineCitationAccuracy = average(
    results.map((result) => (result.baselineCitationCorrect ? 1 : 0)),
  );
  const learningCitationAccuracy = average(
    results.map((result) => (result.learningCitationCorrect ? 1 : 0)),
  );
  const meanBaselineLatency = average(results.map((result) => result.baselineLatencyMs));
  const meanLearningLatency = average(results.map((result) => result.learningLatencyMs));

  return {
    meanBaselineChange,
    meanLearningChange,
    medianBaselineChange: median(baselineChanges),
    medianLearningChange: median(learningChanges),
    improvedShare:
      results.length === 0
        ? null
        : results.filter((result) => result.improved).length / results.length,
    editReductionPct: editReductionPct(meanBaselineChange, meanLearningChange),
    baselineGroundedness,
    learningGroundedness,
    groundednessDelta,
    groundingRegressed:
      results.length === 0
        ? null
        : didGroundingRegress({
            groundednessDelta,
            baselineCitationAccuracy,
            learningCitationAccuracy,
          }),
    baselineCitationAccuracy,
    learningCitationAccuracy,
    latencyDeltaMs:
      meanBaselineLatency === null || meanLearningLatency === null
        ? null
        : meanLearningLatency - meanBaselineLatency,
    tokenDelta:
      results.length === 0
        ? null
        : results.reduce(
            (sum, result) => sum + (result.learningTokens - result.baselineTokens),
            0,
          ),
    costDeltaUsd:
      results.length === 0
        ? null
        : Number(
            results
              .reduce(
                (sum, result) => sum + (result.learningCostUsd - result.baselineCostUsd),
                0,
              )
              .toFixed(8),
          ),
    estimatedCostUsd: Number(
      results
        .reduce(
          (sum, result) => sum + result.baselineCostUsd + result.learningCostUsd,
          0,
        )
        .toFixed(8),
    ),
  };
}

export function isOfflineDemoRuntime(runtime: {
  chatModel: string;
  embeddingModel: string;
}): boolean {
  if (
    runtime.chatModel.startsWith('fake-') ||
    runtime.embeddingModel.startsWith('fake-')
  ) {
    return true;
  }
  if (process.env.NODE_ENV === 'test') {
    return true;
  }
  return process.env.NODE_ENV !== 'production' && !process.env.GEMINI_API_KEY?.trim();
}
