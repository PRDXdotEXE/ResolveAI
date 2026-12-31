import { beforeEach, describe, expect, it } from 'vitest';
import { createMemoryPrisma, type MemoryPrisma } from '../../test/memoryPrisma.js';
import { persistChunkEmbedding } from '../kb.js';
import { hashEmbed, createFakeAiRuntime } from '../rag/fake.js';
import { executeEvalRun } from '../evals.js';

const REFUND_POLICY =
  'Customers may request a refund within 14 days of delivery if the item is unused and the original receipt or order number is provided. Refunds return to the original payment method within 5 business days.';

describe('eval engine', () => {
  let db: MemoryPrisma;

  beforeEach(async () => {
    db = createMemoryPrisma();
    await db.user.create({
      data: {
        email: 'alex@example.com',
        name: 'Alex Agent',
        passwordHash: 'hash',
        role: 'AGENT',
      },
    });
    await seedRefundChunk(db);
  });

  it('runs golden cases through retrieval, draft generation, and the judge', async () => {
    const answer = await db.evalCase.create({
      data: {
        name: 'Refund window',
        question: 'Can I get a refund within 14 days if I have the receipt?',
        expectedBehavior: 'ANSWER',
        expectedDocTitle: 'Refund Policy',
        expectedKeyPoints: ['14 days', 'receipt'],
      },
    });
    const refuse = await db.evalCase.create({
      data: {
        name: 'Weather',
        question: 'What will the weather be in Chicago tomorrow afternoon?',
        expectedBehavior: 'REFUSE',
        expectedDocTitle: null,
        expectedKeyPoints: ['refuse out of scope weather'],
      },
    });

    const agent = db.__users[0];
    if (!agent) {
      throw new Error('missing agent');
    }

    const runtime = createFakeAiRuntime({
      embed: (text) =>
        text.toLowerCase().includes('weather')
          ? hashEmbed('unrelated astronomy nebula')
          : hashEmbed(text),
      generate: async (prompt) => {
        if (prompt.includes('EVAL_JUDGE')) {
          return {
            groundednessScore: 0.91,
            relevanceScore: 0.88,
            judgeReasoning: 'The case matched the expected support behavior.',
          };
        }
        return {
          draftReply: 'Refunds are available within 14 days with a receipt.',
          citations: [
            {
              chunkId: db.__kbChunks[0]?.id ?? 'missing',
              documentTitle: 'Refund Policy',
              excerpt: '14 days',
            },
          ],
          confidence: 0.86,
          needsHuman: false,
          refusalReason: null,
        };
      },
    });

    const run = await executeEvalRun(db, runtime, agent, {
      promptVersion: 'v-test',
    });

    expect(run.status).toBe('COMPLETED');
    expect(run.promptVersion).toBe('v-test');
    expect(run.totalCases).toBe(2);
    expect(run.results).toHaveLength(2);
    expect(run.results.map((result) => result.caseId).sort()).toEqual(
      [answer.id, refuse.id].sort(),
    );

    const answerResult = run.results.find((result) => result.caseId === answer.id);
    const refuseResult = run.results.find((result) => result.caseId === refuse.id);
    expect(answerResult?.passed).toBe(true);
    expect(answerResult?.citationCorrect).toBe(true);
    expect(refuseResult?.shouldRefuse).toBe(true);
    expect(refuseResult?.passed).toBe(true);
    expect(run.passedCases).toBe(2);
    expect(run.avgGroundedness).toBeGreaterThan(0.8);
  });

  it('records a per-case error without aborting the rest of the run', async () => {
    await db.evalCase.create({
      data: {
        name: 'Broken',
        question: 'Can I get a refund within 14 days if I have the receipt?',
        expectedBehavior: 'ANSWER',
        expectedDocTitle: 'Refund Policy',
        expectedKeyPoints: ['14 days'],
      },
    });
    await db.evalCase.create({
      data: {
        name: 'Weather',
        question: 'What will the weather be in Chicago tomorrow afternoon?',
        expectedBehavior: 'REFUSE',
        expectedKeyPoints: ['refuse'],
      },
    });

    const agent = db.__users[0];
    if (!agent) {
      throw new Error('missing agent');
    }

    let draftCalls = 0;
    const runtime = createFakeAiRuntime({
      minSimilarity: 0.2,
      generate: async (prompt) => {
        if (prompt.includes('EVAL_JUDGE')) {
          return {
            groundednessScore: 0.9,
            relevanceScore: 0.9,
            judgeReasoning: 'Looks consistent.',
          };
        }
        draftCalls += 1;
        // The first case fails on the chosen model and on the fallback tier.
        if (draftCalls <= 2) {
          throw new Error('Gemini request failed with status 429');
        }
        return {
          draftReply: 'Refunds are available within 14 days with a receipt.',
          citations: [
            {
              chunkId: db.__kbChunks[0]?.id ?? 'missing',
              documentTitle: 'Refund Policy',
              excerpt: '14 days',
            },
          ],
          confidence: 0.8,
          needsHuman: false,
          refusalReason: null,
        };
      },
    });

    const run = await executeEvalRun(db, runtime, agent, {});

    expect(run.status).toBe('COMPLETED');
    expect(run.results).toHaveLength(2);
    expect(run.results.some((result) => result.outcome === 'ERRORED')).toBe(true);
    expect(run.results.some((result) => result.outcome !== 'ERRORED')).toBe(true);
    expect(run.erroredCases).toBe(1);
    expect(run.scoredCases).toBe(1);
    expect(run.results.find((result) => result.outcome === 'ERRORED')?.errorKind).toBe(
      'RATE_LIMIT',
    );
    expect(run.citationAccuracy).toBe(1);
  });
});

async function seedRefundChunk(db: MemoryPrisma): Promise<void> {
  const document = await db.kbDocument.create({
    data: {
      title: 'Refund Policy',
      source: 'SEED',
      content: REFUND_POLICY,
    },
  });
  const chunk = await db.kbChunk.create({
    data: {
      documentId: document.id,
      content: REFUND_POLICY,
      chunkIndex: 0,
    },
  });
  await persistChunkEmbedding(db, chunk.id, hashEmbed(REFUND_POLICY));
}
