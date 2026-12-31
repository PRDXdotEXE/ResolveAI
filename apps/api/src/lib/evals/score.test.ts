import { describe, expect, it } from 'vitest';
import {
  citationSupportsClaim,
  didCasePass,
  didRefuse,
  isCitationCorrect,
  isRefusalCorrect,
  keyPointCoverage,
  retrievalRecallAtK,
  scoreEvalCase,
} from './score.js';
import { estimateEvalCostUsd } from './cost.js';
import { average, mapWithConcurrency, percentile } from './concurrency.js';
import { parseJudgeOutput } from './judge.js';
import { classifyEvalError } from './errors.js';
import { aggregateRunMetrics } from './aggregate.js';
import { AppError } from '../errors.js';

const refundChunk = {
  chunkId: 'c-refund',
  documentTitle: 'Refund Policy',
  excerpt: 'within 14 days of delivery',
  content:
    'Customers may request a refund within 14 days of delivery when the item is unused and the original receipt or order number is provided.',
};

const shippingChunk = {
  chunkId: 'c-ship',
  documentTitle: 'Shipping & Delivery',
  excerpt: '3 to 5 business days',
  content:
    'Standard shipping within the continental United States takes 3 to 5 business days after the order is packed.',
};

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

  it('fails citation accuracy when the cited chunk does not support the claim', () => {
    expect(
      citationSupportsClaim({
        chunk: shippingChunk,
        draftReply:
          'Customers may request a refund within 14 days of delivery when the item is unused.',
        expectedKeyPoints: ['Refunds are allowed within 14 days of delivery'],
      }),
    ).toBe(false);
    expect(
      isCitationCorrect({
        expectedBehavior: 'ANSWER',
        expectedDocTitle: 'Refund Policy',
        citations: [
          {
            chunkId: shippingChunk.chunkId,
            documentTitle: 'Refund Policy',
            excerpt: shippingChunk.excerpt,
          },
        ],
        citedChunks: [shippingChunk],
        draftReply:
          'Customers may request a refund within 14 days of delivery when the item is unused.',
        expectedKeyPoints: ['Refunds are allowed within 14 days of delivery'],
      }),
    ).toBe(false);
  });

  it('scores retrieval recall only when an expected document is named', () => {
    expect(
      retrievalRecallAtK({
        expectedDocTitle: 'Refund Policy',
        retrieved: [{ documentTitle: 'Refund Policy' }, { documentTitle: 'Shipping & Delivery' }],
      }),
    ).toBe(1);
    expect(
      retrievalRecallAtK({
        expectedDocTitle: 'Refund Policy',
        retrieved: [{ documentTitle: 'Shipping & Delivery' }],
      }),
    ).toBe(0);
    expect(
      retrievalRecallAtK({
        expectedDocTitle: null,
        retrieved: [],
      }),
    ).toBeNull();
  });

  it('covers expected key points and forbidden claims', () => {
    expect(
      keyPointCoverage(
        ['14 days of delivery', 'item is unused'],
        'Refunds are allowed within 14 days of delivery when the item is unused.',
        'ANSWER',
      ),
    ).toBe(1);
    expect(
      keyPointCoverage(
        ['MUST NOT: free overnight replacement'],
        'Refunds are allowed within 14 days. We cannot send a free overnight replacement.',
        'ANSWER',
      ),
    ).toBe(1);
    expect(
      keyPointCoverage(
        ['MUST NOT: free overnight replacement'],
        'Yes, we will send a free overnight replacement with your refund.',
        'ANSWER',
      ),
    ).toBe(0);
    expect(
      keyPointCoverage(
        ['MUST NOT: Alaska standard shipping takes 3 to 5 business days'],
        'Standard shipping within the continental United States takes 3 to 5 business days after packing.',
        'ANSWER',
      ),
    ).toBe(1);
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

  it('fails an answer that cites the right document title on the wrong chunk', () => {
    const scored = scoreEvalCase({
      expectedBehavior: 'ANSWER',
      expectedDocTitle: 'Refund Policy',
      expectedKeyPoints: ['Refunds are allowed within 14 days of delivery'],
      category: 'CORE',
      draftReply:
        'Customers may request a refund within 14 days of delivery when the item is unused.',
      shouldRefuse: false,
      citations: [
        {
          chunkId: shippingChunk.chunkId,
          documentTitle: 'Refund Policy',
          excerpt: shippingChunk.excerpt,
        },
      ],
      retrieved: [
        { documentTitle: 'Refund Policy', content: refundChunk.content },
        { documentTitle: 'Shipping & Delivery', content: shippingChunk.content },
      ],
      citedChunks: [shippingChunk],
      groundednessScore: 0.9,
      relevanceScore: 0.9,
    });
    expect(scored.outcome).toBe('FAILED');
    expect(scored.metrics.citationCorrect).toBe(false);
  });

  it('accepts citations when the cited chunks collectively support the key points', () => {
    expect(
      isCitationCorrect({
        expectedBehavior: 'ANSWER',
        expectedDocTitle: 'Refund Policy',
        citations: [
          {
            chunkId: refundChunk.chunkId,
            documentTitle: 'Refund Policy',
            excerpt: refundChunk.excerpt,
          },
        ],
        citedChunks: [refundChunk],
        draftReply:
          'Customers may request a refund within 14 days of delivery when the item is unused.',
        expectedKeyPoints: ['Refunds are allowed within 14 days of delivery'],
      }),
    ).toBe(true);
  });
});

describe('eval infrastructure errors', () => {
  it('classifies Gemini 429s as rate-limit errors, not quality failures', () => {
    expect(
      classifyEvalError(
        new AppError(502, 'AI_PROVIDER_ERROR', 'Gemini request failed with status 429'),
      ).kind,
    ).toBe('RATE_LIMIT');
    expect(classifyEvalError(new AppError(504, 'AI_TIMEOUT', 'The AI provider timed out')).kind).toBe(
      'TIMEOUT',
    );
  });

  it('excludes errored cases from quality averages', () => {
    const metrics = aggregateRunMetrics([
      {
        outcome: 'PASSED',
        category: 'CORE',
        retrievalRecall: 1,
        citationCorrect: true,
        keyPointCoverage: 1,
        refusalCorrect: true,
        groundednessScore: 0.9,
        relevanceScore: 0.9,
        latencyMs: 10,
        inputTokens: 1,
        outputTokens: 1,
        estimatedCostUsd: 0,
      },
      {
        outcome: 'ERRORED',
        category: 'CORE',
        retrievalRecall: null,
        citationCorrect: false,
        keyPointCoverage: null,
        refusalCorrect: false,
        groundednessScore: null,
        relevanceScore: null,
        latencyMs: 10,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
      },
    ]);

    expect(metrics.scoredCases).toBe(1);
    expect(metrics.passedCases).toBe(1);
    expect(metrics.erroredCases).toBe(1);
    expect(metrics.failedCases).toBe(0);
    expect(metrics.citationAccuracy).toBe(1);
    expect(metrics.refusalAccuracy).toBe(1);
    expect(metrics.retrievalRecall).toBe(1);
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
