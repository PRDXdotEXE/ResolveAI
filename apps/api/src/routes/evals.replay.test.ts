import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  ApiErrorSchema,
  CreateReplayRunResponseSchema,
  ReplayRunDetailResponseSchema,
  ReplayRunListResponseSchema,
} from '@resolveai/shared';
import { createApp } from '../app.js';
import { hashPassword } from '../lib/auth.js';
import { persistChunkEmbedding } from '../lib/kb.js';
import { createFakeAiRuntime, hashEmbed } from '../lib/rag/fake.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

const REFUND_POLICY =
  'Customers may request a refund within 14 days of delivery if they still have the original receipt. Refunds return to the original payment method within 5 business days.';

describe('learning replay API', () => {
  let db: MemoryPrisma;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createMemoryPrisma();
    app = createApp(db, undefined, createFakeAiRuntime({ minSimilarity: 0.2 }));
  });

  it('lets an admin run a leave-one-out replay and labels the fake runtime', async () => {
    const admin = await createUserAndLogin(app, db, 'ADMIN');
    await seedRefundDocument(db);
    seedExample(db, {
      id: 'held-out',
      conversationId: 'thread-a',
      customerMessage: 'Can I get a refund if I still have the receipt?',
      sentReply:
        'Yes. Unused items can be refunded within 14 days of delivery when you still have the original receipt.',
    });
    seedExample(db, {
      id: 'same-thread',
      conversationId: 'thread-a',
      customerMessage: 'How long until my refund hits my card?',
      sentReply: 'Refunds return to the original payment method within 5 business days.',
    });
    seedExample(db, {
      id: 'other-thread',
      conversationId: 'thread-b',
      customerMessage: 'Can I get a refund if I still have the receipt?',
      sentReply:
        'Yes. Unused items can be refunded within 14 days of delivery when you still have the original receipt.',
    });
    seedExample(db, {
      id: 'rejected',
      conversationId: 'thread-c',
      customerMessage: 'I opened a hygiene product. Can I send it back?',
      sentReply: null,
      outcome: 'REJECTED',
    });

    const created = await request(app)
      .post('/api/evals/replay')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ limit: 20 });
    expect(created.status).toBe(201);
    const run = CreateReplayRunResponseSchema.parse(created.body).run;
    expect(run.kind).toBe('REPLAY');
    expect(run.status).toBe('COMPLETED');
    expect(run.offlineDemo).toBe(true);
    expect(run.totalCases).toBe(3);
    expect(run.results.every((result) => result.exampleId !== 'rejected')).toBe(true);

    const heldOut = run.results.find((result) => result.exampleId === 'held-out');
    expect(heldOut).toBeTruthy();
    expect(heldOut?.learnedFromIds).not.toContain('held-out');
    expect(heldOut?.learnedFromIds).not.toContain('same-thread');
    expect(heldOut?.learnedFromIds).toContain('other-thread');

    const listed = await request(app)
      .get('/api/evals/replay')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(ReplayRunListResponseSchema.parse(listed.body).runs[0]?.id).toBe(run.id);

    const detail = await request(app)
      .get(`/api/evals/replay/${run.id}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(ReplayRunDetailResponseSchema.parse(detail.body).run.results).toHaveLength(3);

    const goldenHistory = await request(app)
      .get('/api/evals/runs')
      .set('Authorization', `Bearer ${admin.token}`);
    expect(goldenHistory.body.runs).toEqual([]);
  }, 15_000);

  it('caps cases at 20, rejects agents from starting a run, and requires auth', async () => {
    const admin = await createUserAndLogin(app, db, 'ADMIN');
    const agent = await createUserAndLogin(app, db, 'AGENT', 'agent@example.com');
    await seedRefundDocument(db);
    for (let index = 0; index < 21; index += 1) {
      seedExample(db, {
        id: `ex-${index}`,
        conversationId: `thread-${index}`,
        customerMessage: `Refund question ${index} with a receipt`,
        sentReply: 'Refunds are available within 14 days with a receipt.',
      });
    }

    const forbidden = await request(app)
      .post('/api/evals/replay')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    expect(forbidden.status).toBe(403);
    expect(ApiErrorSchema.parse(forbidden.body).error.code).toBe('FORBIDDEN');

    const unauthenticated = await request(app).get('/api/evals/replay');
    expect(unauthenticated.status).toBe(401);

    const overCap = await request(app)
      .post('/api/evals/replay')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ limit: 21 });
    expect(overCap.status).toBe(400);

    const capped = await request(app)
      .post('/api/evals/replay')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ limit: 20 });
    expect(capped.status).toBe(201);
    expect(CreateReplayRunResponseSchema.parse(capped.body).run.totalCases).toBe(20);

    const readable = await request(app)
      .get('/api/evals/replay')
      .set('Authorization', `Bearer ${agent.token}`);
    expect(readable.status).toBe(200);
  });

  it('returns 400 when no eligible examples exist', async () => {
    const admin = await createUserAndLogin(app, db, 'ADMIN');
    const empty = await request(app)
      .post('/api/evals/replay')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({});
    expect(empty.status).toBe(400);
    expect(ApiErrorSchema.parse(empty.body).error.code).toBe('VALIDATION_ERROR');
  });
});

async function seedRefundDocument(db: MemoryPrisma): Promise<void> {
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

function seedExample(
  db: MemoryPrisma,
  input: {
    id: string;
    conversationId: string;
    customerMessage: string;
    sentReply: string | null;
    outcome?: 'APPROVED' | 'EDITED' | 'REJECTED';
  },
) {
  db.__replyExamples.push({
    id: input.id,
    draftId: `${input.id}-draft`,
    conversationId: input.conversationId,
    customerMessage: input.customerMessage,
    sentReply: input.sentReply,
    outcome: input.outcome ?? 'EDITED',
    category: 'NONE',
    lesson: 'State the refund window.',
    rejectReason: null,
    changeRatio: 0.2,
    questionEmbedding: hashEmbed(input.customerMessage),
    active: true,
    labeledAt: new Date(),
    createdAt: new Date(),
  });
}

async function createUserAndLogin(
  app: ReturnType<typeof createApp>,
  db: MemoryPrisma,
  role: 'AGENT' | 'ADMIN',
  email = `${role.toLowerCase()}@example.com`,
): Promise<{ token: string }> {
  await db.user.create({
    data: {
      email,
      name: role,
      passwordHash: await hashPassword('password123'),
      role,
    },
  });

  const response = await request(app).post('/api/auth/login').send({
    email,
    password: 'password123',
  });

  return { token: response.body.token as string };
}
