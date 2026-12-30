import { describe, expect, it } from 'vitest';
import {
  aggregateReplayResults,
  changeRatioAgainstHuman,
  didGroundingRegress,
  didLearningImprove,
  editReductionPct,
  isOfflineDemoRuntime,
  median,
} from './replayMetrics.js';

describe('replay metric math', () => {
  it('scores identical replies as zero change and distant replies near one', () => {
    expect(changeRatioAgainstHuman('same reply', 'same reply')).toBe(0);
    expect(changeRatioAgainstHuman('abc', 'xyz')).toBeGreaterThan(0.5);
  });

  it('computes relative edit reduction, improved share, and medians', () => {
    expect(editReductionPct(0.8, 0.4)).toBeCloseTo(0.5);
    expect(editReductionPct(0, 0)).toBe(0);
    expect(didLearningImprove(0.8, 0.4)).toBe(true);
    expect(didLearningImprove(0.4, 0.4)).toBe(false);
    expect(median([0.2, 0.8, 0.4])).toBe(0.4);
    expect(median([0.2, 0.8])).toBe(0.5);

    const aggregates = aggregateReplayResults([
      caseResult({ baseline: 0.8, learning: 0.4, improved: true }),
      caseResult({ baseline: 0.6, learning: 0.6, improved: false }),
    ]);
    expect(aggregates.meanBaselineChange).toBeCloseTo(0.7);
    expect(aggregates.meanLearningChange).toBeCloseTo(0.5);
    expect(aggregates.improvedShare).toBe(0.5);
    expect(aggregates.editReductionPct).toBeCloseTo(0.2 / 0.7);
    expect(aggregates.tokenDelta).toBe(20);
  });

  it('labels a keyless local runtime as an offline demo even with Gemini model names', () => {
    const previousKey = process.env.GEMINI_API_KEY;
    const previousEnv = process.env.NODE_ENV;
    process.env.GEMINI_API_KEY = '';
    process.env.NODE_ENV = 'development';
    try {
      expect(
        isOfflineDemoRuntime({
          chatModel: 'gemini-3.5-flash-lite',
          embeddingModel: 'gemini-embedding-001',
        }),
      ).toBe(true);
    } finally {
      process.env.GEMINI_API_KEY = previousKey;
      process.env.NODE_ENV = previousEnv;
    }
  });

  it('flags a grounding regression when groundedness or citations drop', () => {
    expect(
      didGroundingRegress({
        groundednessDelta: -0.06,
        baselineCitationAccuracy: 1,
        learningCitationAccuracy: 1,
      }),
    ).toBe(true);
    expect(
      didGroundingRegress({
        groundednessDelta: 0,
        baselineCitationAccuracy: 1,
        learningCitationAccuracy: 0.5,
      }),
    ).toBe(true);
    expect(
      didGroundingRegress({
        groundednessDelta: -0.01,
        baselineCitationAccuracy: 1,
        learningCitationAccuracy: 1,
      }),
    ).toBe(false);
  });
});

function caseResult(input: {
  baseline: number;
  learning: number;
  improved: boolean;
}) {
  return {
    baselineChangeRatio: input.baseline,
    learningChangeRatio: input.learning,
    improved: input.improved,
    baselineGroundedness: 0.9,
    learningGroundedness: 0.9,
    baselineCitationCorrect: true,
    learningCitationCorrect: true,
    baselineLatencyMs: 10,
    learningLatencyMs: 20,
    baselineTokens: 10,
    learningTokens: 20,
    baselineCostUsd: 0.001,
    learningCostUsd: 0.002,
  };
}
