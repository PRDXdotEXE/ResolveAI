import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  ApiErrorSchema,
  CreateKbDocumentResponseSchema,
  KbDocumentListResponseSchema,
} from '@resolveai/shared';
import { createApp } from '../app.js';
import { hashPassword } from '../lib/auth.js';
import { chunkText } from '../lib/rag/chunk.js';
import { createFakeAiRuntime } from '../lib/rag/fake.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

const REFUND_POLICY = [
  'ResolveAI Refund Policy.',
  'Customers may request a refund within 14 days of delivery if the item is unused and the original receipt is provided.',
  'Refunds are returned to the original payment method within 5 business days after the warehouse confirms the return.',
  'Digital goods are refundable only when the download has not started.',
  'Shipping fees are refunded when the return is caused by a ResolveAI error.',
].join(' ');

describe('knowledge base API', () => {
  let db: MemoryPrisma;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createMemoryPrisma();
    app = createApp(db, undefined, createFakeAiRuntime());
  });

  it('lets an agent upload, list, and delete a chunked document', async () => {
    const agent = await createAgentAndLogin(app, db);

    const created = await request(app)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({
        title: 'Refund Policy',
        sourceType: 'MANUAL',
        content: REFUND_POLICY.repeat(4),
      });

    expect(created.status).toBe(201);
    const document = CreateKbDocumentResponseSchema.parse(created.body).document;
    expect(document.chunkCount).toBe(chunkText(REFUND_POLICY.repeat(4)).length);
    expect(document.chunkCount).toBeGreaterThan(1);
    expect(db.__kbChunks.every((chunk) => (chunk.embedding?.length ?? 0) === 768)).toBe(
      true,
    );

    const listed = await request(app)
      .get('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`);
    expect(listed.status).toBe(200);
    expect(KbDocumentListResponseSchema.parse(listed.body).documents).toHaveLength(1);

    const removed = await request(app)
      .delete(`/api/kb/documents/${document.id}`)
      .set('Authorization', `Bearer ${agent.token}`);
    expect(removed.status).toBe(204);
    expect(db.__kbDocuments).toHaveLength(0);
    expect(db.__kbChunks).toHaveLength(0);
  });

  it('returns 404 when deleting a missing document', async () => {
    const agent = await createAgentAndLogin(app, db);
    const response = await request(app)
      .delete('/api/kb/documents/missing')
      .set('Authorization', `Bearer ${agent.token}`);
    expect(response.status).toBe(404);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('NOT_FOUND');
  });

  it('rejects customers and NUL bytes', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);

    const forbidden = await request(app)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ title: 'Refund Policy', content: REFUND_POLICY });
    expect(forbidden.status).toBe(403);

    const invalid = await request(app)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ title: 'Refund\u0000Policy', content: REFUND_POLICY });
    expect(invalid.status).toBe(400);
    expect(ApiErrorSchema.parse(invalid.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('rate limits knowledge-base uploads per agent', async () => {
    const limited = createApp(
      db,
      undefined,
      createFakeAiRuntime({ kbRateLimit: { limit: 1, windowMs: 60_000 } }),
    );
    const agent = await createAgentAndLogin(limited, db);

    const first = await request(limited)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ title: 'Refund Policy', content: REFUND_POLICY });
    const second = await request(limited)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ title: 'Shipping', content: REFUND_POLICY });

    expect(first.status).toBe(201);
    expect(second.status).toBe(429);
    expect(ApiErrorSchema.parse(second.body).error.code).toBe('RATE_LIMITED');
    expect(second.headers['retry-after']).toBeTruthy();
  });
});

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
