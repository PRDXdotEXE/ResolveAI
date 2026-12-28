import { describe, expect, it } from 'vitest';
import {
  didCasePass,
  didRefuse,
  isCitationCorrect,
  isRefusalCorrect,
} from './score.js';
import { estimateEvalCostUsd } from './cost.js';
import { average, mapWithConcurrency, percentile } from './concurrency.js';
import { parseJudgeOutput } from './judge.js';

describe('eval scoring', () => {
  it('treats needsHuman drafts as refusals', () => {
    expect(
      didRefuse({ needsHuman: true, refusalReason: 'Out of scope', grounded: false }),
    ).toBe(true);
    expect(didRefuse({ needsHuman: false, refusalReason: null, grounded: true })).toBe(
      false,
    );
  });

  it('matches refusal correctness to expected behavior', () => {
    expect(isRefusalCorrect('REFUSE', true)).toBe(true);
    expect(isRefusalCorrect('ANSWER', true)).toBe(false);
  });

  it('requires the expected document citation for answer cases', () => {
    expect(
      isCitationCorrect({
        expectedBehavior: 'ANSWER',
        expectedDocTitle: 'Refund Policy',
        citations: [
          {
            chunkId: 'c1',
            documentTitle: 'Refund Policy',
            excerpt: '14 days',
          },
        ],
      }),
    ).toBe(true);
    expect(
      isCitationCorrect({
        expectedBehavior: 'REFUSE',
        expectedDocTitle: null,
        citations: [],
      }),
    ).toBe(true);
    expect(
      isCitationCorrect({
        expectedBehavior: 'REFUSE',
        expectedDocTitle: null,
        citations: [
          {
            chunkId: 'c1',
            documentTitle: 'Refund Policy',
            excerpt: '14 days',
          },
        ],
      }),
    ).toBe(false);
  });

  it('does not require groundedness thresholds for correct refusals', () => {
    expect(
      didCasePass({
        expectedBehavior: 'REFUSE',
        refusalCorrect: true,
        citationCorrect: true,
        groundednessScore: 0.2,
        relevanceScore: 0.2,
        error: null,
      }),
    ).toBe(true);
    expect(
      didCasePass({
        expectedBehavior: 'ANSWER',
        refusalCorrect: true,
        citationCorrect: true,
        groundednessScore: 0.9,
        relevanceScore: 0.4,
        error: null,
      }),
    ).toBe(false);
  });
});

describe('eval judge parsing and cost', () => {
  it('accepts strict 0-1 judge JSON and rejects out-of-range scores', () => {
    expect(
      parseJudgeOutput({
        groundednessScore: 0.8,
        relevanceScore: 0.7,
        judgeReasoning: 'Grounded in the refund policy.',
      }),
    ).toMatchObject({ groundednessScore: 0.8 });

    expect(() =>
      parseJudgeOutput({
        groundednessScore: 1.4,
        relevanceScore: 0.7,
        judgeReasoning: 'Too high',
      }),
    ).toThrow();
  });

  it('estimates Gemini Flash-Lite and embedding cost from token counts', () => {
    expect(
      estimateEvalCostUsd({
        chatInputTokens: 1_000_000,
        chatOutputTokens: 1_000_000,
        embeddingTokens: 1_000_000,
      }),
    ).toBe(2.95);
  });
});

describe('eval concurrency helpers', () => {
  it('runs work with a bounded pool and preserves order', async () => {
    const seen: number[] = [];
    const results = await mapWithConcurrency([1, 2, 3, 4], 2, async (value) => {
      seen.push(value);
      return value * 2;
    });
    expect(results).toEqual([2, 4, 6, 8]);
    expect(seen).toHaveLength(4);
  });

  it('computes averages and p95 latency', () => {
    expect(average([1, 2, 3])).toBe(2);
    expect(percentile([10, 20, 30, 40, 50], 95)).toBe(50);
  });
});
