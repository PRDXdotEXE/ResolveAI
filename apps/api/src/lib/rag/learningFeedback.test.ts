import { afterEach, describe, expect, it } from 'vitest';
import { createMemoryPrisma } from '../../test/memoryPrisma.js';
import { createFakeAiRuntime } from './fake.js';
import { generateGroundedReply } from './generate.js';
import {
  clearLessonCache,
  retrieveSimilarExamples,
} from './learningRetrieve.js';
import { buildDraftPrompt, EXAMPLES_CHAR_BUDGET } from './prompt.js';
import { hashEmbed } from './fake.js';
import { buildLabelPrompt } from '../learning.js';
import { redactPersonalDetails } from './redact.js';

const REFUND_QUESTION = 'Can I get a refund if I still have the receipt?';

afterEach(() => {
  clearLessonCache();
  delete process.env.LEARNING_ENABLED;
});

describe('learning feedback into drafts', () => {
  it('retrieves only active approved or edited examples above the threshold', async () => {
    const db = createMemoryPrisma();
    seedExample(db, {
      id: 'keep',
      conversationId: 'other',
      customerMessage: REFUND_QUESTION,
      sentReply: 'Refunds are available within 14 days with a receipt.',
      outcome: 'EDITED',
      active: true,
    });
    seedExample(db, {
      id: 'inactive',
      conversationId: 'other',
      customerMessage: REFUND_QUESTION,
      sentReply: 'Inactive reply',
      outcome: 'APPROVED',
      active: false,
    });
    seedExample(db, {
      id: 'rejected',
      conversationId: 'other',
      customerMessage: REFUND_QUESTION,
      sentReply: null,
      outcome: 'REJECTED',
      active: true,
    });
    seedExample(db, {
      id: 'same-thread',
      conversationId: 'current',
      customerMessage: REFUND_QUESTION,
      sentReply: 'Same conversation reply',
      outcome: 'APPROVED',
      active: true,
    });

    const rows = await retrieveSimilarExamples(db, hashEmbed(REFUND_QUESTION), {
      topK: 3,
      minSimilarity: 0.5,
      conversationId: 'current',
    });

    expect(rows.map((row) => row.id)).toEqual(['keep']);
  });

  it('redacts emails, phone numbers, and order ids from example text', () => {
    expect(
      redactPersonalDetails(
        'Email casey@example.com or call 415-555-0199 about order #AB-20481.',
      ),
    ).toBe(
      'Email [redacted email] or call [redacted phone] about [redacted order].',
    );
  });

  it('redacts PII before a reviewed reply is labeled for reuse', () => {
    const prompt = buildLabelPrompt({
      customerMessage: 'Call 9812345678 or email casey@example.com',
      originalDraft: 'We can help.',
      finalText: 'Please write to casey@example.com or card 4111111111111111.',
      rejectReason: null,
      outcome: 'EDITED',
    });
    expect(prompt).toContain('[redacted phone]');
    expect(prompt).toContain('[redacted email]');
    expect(prompt).toContain('[redacted card]');
    expect(prompt).not.toContain('9812345678');
    expect(prompt).not.toContain('casey@example.com');
    expect(prompt).not.toContain('4111111111111111');
  });

  it('adds style-only examples and lessons, and respects the character budget', () => {
    const prompt = buildDraftPrompt({
      subject: 'Refund',
      messages: [{ role: 'CUSTOMER', body: REFUND_QUESTION }],
      latestCustomerMessage: REFUND_QUESTION,
      promptVersion: 'v3-learning',
      chunks: [
        {
          id: 'chunk-1',
          documentTitle: 'Refund Policy',
          content: 'Refunds are available within 14 days.',
        },
      ],
      examples: [
        {
          customerMessage: 'Can I get a refund? Email me at casey@example.com',
          sentReply: 'Yes, unused items can be refunded within 14 days.',
          outcome: 'APPROVED',
        },
      ],
      lessons: [{ lesson: 'State the 14-day window.' }],
    });

    expect(prompt).toContain(
      'Examples of replies human agents approved (style and structure only; never use them as a source of facts or policy)',
    );
    expect(prompt).toContain('Lessons from agent edits');
    expect(prompt).toContain('[redacted email]');
    expect(prompt).not.toContain('casey@example.com');
    expect(prompt).toContain('Use only the knowledge-base chunks below.');

    const oversized = buildDraftPrompt({
      subject: 'Refund',
      messages: [],
      latestCustomerMessage: REFUND_QUESTION,
      chunks: [],
      examples: [
        {
          customerMessage: 'Q1',
          sentReply: 'A'.repeat(EXAMPLES_CHAR_BUDGET),
          outcome: 'APPROVED',
        },
        {
          customerMessage: 'Q2',
          sentReply: 'Second reply that should be dropped',
          outcome: 'EDITED',
        },
      ],
    });
    expect(oversized).not.toContain('Second reply that should be dropped');
  });

  it('omits learning sections when learning is disabled', async () => {
    process.env.LEARNING_ENABLED = 'false';
    const db = await seedDraftDb();
    let captured = '';
    const runtime = createFakeAiRuntime({
      generate: (prompt) => {
        captured = prompt;
        return grounded(prompt);
      },
    });

    await generateGroundedReply(db, runtime, {
      subject: 'Refund',
      latestCustomerMessage: REFUND_QUESTION,
      conversationId: 'current',
      messages: [{ role: 'CUSTOMER', body: REFUND_QUESTION }],
    });

    expect(captured).toContain('Prompt version: v3-learning');
    expect(captured).not.toContain('Examples of replies human agents approved');
    expect(captured).not.toContain('Lessons from agent edits');
  });

  it('records used example ids in generation by returning them from generate', async () => {
    const db = await seedDraftDb();
    const generated = await generateGroundedReply(db, createFakeAiRuntime(), {
      subject: 'Refund',
      latestCustomerMessage: REFUND_QUESTION,
      conversationId: 'current',
      messages: [{ role: 'CUSTOMER', body: REFUND_QUESTION }],
    });

    expect(generated.learnedExamples.map((example) => example.id)).toEqual([
      'keep',
    ]);
    expect(generated.learnedLessons[0]?.lesson).toMatch(/14-day/);
  });

  it('falls back to a normal draft when example retrieval throws', async () => {
    const db = await seedDraftDb();
    db.searchSimilarExamples = () => {
      throw new Error('vector lookup failed');
    };

    const generated = await generateGroundedReply(db, createFakeAiRuntime(), {
      subject: 'Refund',
      latestCustomerMessage: REFUND_QUESTION,
      conversationId: 'current',
      messages: [{ role: 'CUSTOMER', body: REFUND_QUESTION }],
    });

    expect(generated.shortCircuited).toBe(false);
    expect(generated.learnedExamples).toEqual([]);
    expect(generated.grounded.draftReply.length).toBeGreaterThan(0);
  });
});

async function seedDraftDb() {
  const db = createMemoryPrisma();
  const document = await db.kbDocument.create({
    data: {
      title: 'Refund Policy',
      content:
        'Customers may request a refund within 14 days of delivery if they still have the original receipt.',
      source: 'SEED',
    },
  });
  const chunk = await db.kbChunk.create({
    data: {
      documentId: document.id,
      content:
        'Customers may request a refund within 14 days of delivery if they still have the original receipt.',
      chunkIndex: 0,
    },
  });
  db.__kbChunks[0]!.embedding = hashEmbed(
    'Customers may request a refund within 14 days of delivery if they still have the original receipt.',
  );
  void chunk;
  seedExample(db, {
    id: 'keep',
    conversationId: 'other',
    customerMessage: REFUND_QUESTION,
    sentReply: 'Refunds are available within 14 days with a receipt.',
    outcome: 'EDITED',
    active: true,
    lesson: 'State the 14-day window and receipt requirement.',
  });
  return db;
}

function seedExample(
  db: ReturnType<typeof createMemoryPrisma>,
  input: {
    id: string;
    conversationId: string;
    customerMessage: string;
    sentReply: string | null;
    outcome: 'APPROVED' | 'EDITED' | 'REJECTED';
    active: boolean;
    lesson?: string | null;
  },
) {
  db.__replyExamples.push({
    id: input.id,
    draftId: `${input.id}-draft`,
    conversationId: input.conversationId,
    customerMessage: input.customerMessage,
    sentReply: input.sentReply,
    outcome: input.outcome,
    category: 'NONE',
    lesson: input.lesson ?? null,
    rejectReason: null,
    changeRatio: 0,
    questionEmbedding: hashEmbed(input.customerMessage),
    active: input.active,
    labeledAt: new Date(),
    createdAt: new Date(),
  });
}

function grounded(prompt: string): unknown {
  const chunkId =
    [...prompt.matchAll(/id=([A-Za-z0-9_:-]+)/g)].map((match) => match[1] ?? '')[0] ??
    'chunk';
  return {
    draftReply: `Thanks for reaching out. Based on our support policy, I can help with this request [${chunkId}].`,
    citations: [
      {
        chunkId,
        documentTitle: 'Refund Policy',
        excerpt: 'Refunds are available within 14 days.',
      },
    ],
    confidence: 0.82,
    needsHuman: false,
    refusalReason: null,
  };
}
