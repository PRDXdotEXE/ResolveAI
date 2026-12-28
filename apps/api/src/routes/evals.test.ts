import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  ApiErrorSchema,
  CreateEvalCaseResponseSchema,
  CreateEvalRunResponseSchema,
  EvalCaseListResponseSchema,
  EvalRunDetailResponseSchema,
  EvalRunListResponseSchema,
} from '@resolveai/shared';
import { createApp } from '../app.js';
import { hashPassword } from '../lib/auth.js';
import { persistChunkEmbedding } from '../lib/kb.js';
import { createFakeAiRuntime, hashEmbed } from '../lib/rag/fake.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

const REFUND_POLICY =
  'Customers may request a refund within 14 days of delivery if they still have the original receipt. Refunds return to the original payment method within 5 business days.';

describe('evals API', () => {
  let db: MemoryPrisma;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createMemoryPrisma();
    app = createApp(db, undefined, createFakeAiRuntime({ minSimilarity: 0.2 }));
  });

  it('lets an agent manage cases and execute a scored run', async () => {
    const agent = await createAgentAndLogin(app, db);
    await seedRefundDocument(db);

    const created = await request(app)
      .post('/api/evals/cases')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({
        name: 'Refund window',
        question: 'Can I get a refund within 14 days if I have the receipt?',
        expectedBehavior: 'ANSWER',
        expectedDocTitle: 'Refund Policy',
        expectedKeyPoints: ['14 days', 'receipt'],
      });
    expect(created.status).toBe(201);
    const evalCase = CreateEvalCaseResponseSchema.parse(created.body).case;

    const listed = await request(app)
      .get('/api/evals/cases')
      .set('Authorization', `Bearer ${agent.token}`);
    expect(listed.status).toBe(200);
    expect(EvalCaseListResponseSchema.parse(listed.body).cases).toHaveLength(1);

    const ran = await request(app)
      .post('/api/evals/runs')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ promptVersion: 'v2', caseIds: [evalCase.id] });
    expect(ran.status).toBe(201);
    const run = CreateEvalRunResponseSchema.parse(ran.body).run;
    expect(run.status).toBe('COMPLETED');
    expect(run.promptVersion).toBe('v2');
    expect(run.results).toHaveLength(1);
    expect(run.results[0]?.question).toContain('refund');

    const history = await request(app)
      .get('/api/evals/runs')
      .set('Authorization', `Bearer ${agent.token}`);
    expect(EvalRunListResponseSchema.parse(history.body).runs[0]?.id).toBe(run.id);

    const detail = await request(app)
      .get(`/api/evals/runs/${run.id}`)
      .set('Authorization', `Bearer ${agent.token}`);
    expect(EvalRunDetailResponseSchema.parse(detail.body).run.results).toHaveLength(1);

    const removed = await request(app)
      .delete(`/api/evals/cases/${evalCase.id}`)
      .set('Authorization', `Bearer ${agent.token}`);
    expect(removed.status).toBe(204);
  });

  it('rejects customers, missing auth, and invalid payloads', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);

    const unauthenticated = await request(app).get('/api/evals/cases');
    expect(unauthenticated.status).toBe(401);

    const forbidden = await request(app)
      .get('/api/evals/runs')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(forbidden.status).toBe(403);
    expect(ApiErrorSchema.parse(forbidden.body).error.code).toBe('FORBIDDEN');

    const invalid = await request(app)
      .post('/api/evals/cases')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({
        name: 'Bad\u0000case',
        question: 'Hello',
        expectedBehavior: 'ANSWER',
      });
    expect(invalid.status).toBe(400);
    expect(ApiErrorSchema.parse(invalid.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 404 for a missing run and 400 when no cases exist', async () => {
    const agent = await createAgentAndLogin(app, db);

    const missing = await request(app)
      .get('/api/evals/runs/missing')
      .set('Authorization', `Bearer ${agent.token}`);
    expect(missing.status).toBe(404);

    const empty = await request(app)
      .post('/api/evals/runs')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    expect(empty.status).toBe(400);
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

async function registerCustomer(
  app: ReturnType<typeof createApp>,
  email: string,
): Promise<{ token: string }> {
  const response = await request(app).post('/api/auth/register').send({
    email,
    password: 'password123',
    name: 'Customer',
  });
  return { token: response.body.token as string };
}

async function createAgentAndLogin(
  app: ReturnType<typeof createApp>,
  db: MemoryPrisma,
): Promise<{ token: string }> {
  await db.user.create({
    data: {
      email: 'agent@example.com',
      name: 'Agent',
      passwordHash: await hashPassword('password123'),
      role: 'AGENT',
    },
  });

  const response = await request(app).post('/api/auth/login').send({
    email: 'agent@example.com',
    password: 'password123',
  });

  return { token: response.body.token as string };
}
