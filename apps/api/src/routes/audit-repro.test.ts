import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  ApiErrorSchema,
  CreateEvalCaseResponseSchema,
  CreateEvalRunResponseSchema,
  CreateKbDocumentResponseSchema,
  DraftListResponseSchema,
  EvalRunDetailResponseSchema,
  GenerateDraftResponseSchema,
} from '@resolveai/shared';
import { createApp } from '../app.js';
import { hashPassword } from '../lib/auth.js';
import { createFakeAiRuntime, hashEmbed } from '../lib/rag/fake.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

const REFUND_POLICY =
  'Customers may request a refund within 14 days of delivery if they still have the original receipt. Refunds return to the original payment method within 5 business days.';

describe('audit repro', () => {
  let db: MemoryPrisma;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createMemoryPrisma();
    app = createApp(db, undefined, createFakeAiRuntime());
  });

  it('does not send a draft after a concurrent customer message marks it stale', async () => {
    const { agent, customer, conversation } = await seedRefundConversation(app, db);
    const generated = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const draftId = GenerateDraftResponseSchema.parse(generated.body).draft.id;
    const before = db.__messages.length;

    const [approve] = await Promise.all([
      request(app)
        .post(`/api/drafts/${draftId}/approve`)
        .set('Authorization', `Bearer ${agent.token}`)
        .send({}),
      request(app)
        .post(`/api/conversations/${conversation.id}/messages`)
        .set('Authorization', `Bearer ${customer.token}`)
        .send({ body: 'Also, can I exchange it?', clientMessageId: 'cust-race' }),
    ]);

    const listed = await request(app)
      .get(`/api/conversations/${conversation.id}/drafts`)
      .set('Authorization', `Bearer ${agent.token}`);
    const draft = DraftListResponseSchema.parse(listed.body).drafts.find(
      (item) => item.id === draftId,
    );
    const sentDraft = db.__messages.some((message) =>
      message.clientMessageId.startsWith('draft:'),
    );

    if (approve.status === 200) {
      expect(draft?.status).toBe('APPROVED');
      expect(sentDraft).toBe(true);
    } else {
      expect(approve.status).toBe(409);
      expect(draft?.status).toBe('STALE');
      expect(sentDraft).toBe(false);
      expect(db.__messages.length).toBe(before + 1);
    }
  });

  it('lets only one of approve or edit-and-send succeed', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const generated = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const draft = GenerateDraftResponseSchema.parse(generated.body).draft;
    const originalFind = db.aiDraft.findUnique.bind(db.aiDraft);
    let arrived = 0;
    let release: (() => void) | undefined;
    const bothLoaded = new Promise<void>((resolve) => {
      release = resolve;
    });
    db.aiDraft.findUnique = (async (args: { where: { id: string } }) => {
      const row = await originalFind(args);
      arrived += 1;
      if (arrived >= 2) {
        release?.();
      }
      await bothLoaded;
      return row;
    }) as unknown as typeof db.aiDraft.findUnique;
    const before = db.__messages.filter((message) => message.senderId !== conversation.customerId)
      .length;

    const [approve, edit] = await Promise.all([
      request(app)
        .post(`/api/drafts/${draft.id}/approve`)
        .set('Authorization', `Bearer ${agent.token}`)
        .send({}),
      request(app)
        .post(`/api/drafts/${draft.id}/edit-and-send`)
        .set('Authorization', `Bearer ${agent.token}`)
        .send({ editedBody: 'Edited reply for the refund question.' }),
    ]);

    const successes = [approve.status, edit.status].filter((status) => status === 200);
    const conflicts = [approve.status, edit.status].filter((status) => status === 409);
    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(1);
    expect(
      db.__messages.filter((message) => message.senderId !== conversation.customerId),
    ).toHaveLength(before + 1);
  });

  it('leaves only one PENDING draft after concurrent generation', async () => {
    const runtime = createFakeAiRuntime({
      generate: async () => {
        await new Promise((resolve) => setTimeout(resolve, 40));
        return {
          draftReply: 'Refunds are available within 14 days with a receipt.',
          citations: [],
          confidence: 0.9,
          needsHuman: false,
          refusalReason: null,
        };
      },
    });
    app = createApp(db, undefined, runtime);
    const { agent, conversation } = await seedRefundConversation(app, db);
    const originalCreate = db.aiDraft.create.bind(db.aiDraft);
    let created = 0;
    let release: (() => void) | undefined;
    const bothCreated = new Promise<void>((resolve) => {
      release = resolve;
    });
    db.aiDraft.create = (async (args: never) => {
      const row = await originalCreate(args);
      created += 1;
      if (created >= 2) {
        release?.();
      }
      await bothCreated;
      return row;
    }) as unknown as typeof db.aiDraft.create;

    await Promise.all([
      request(app)
        .post(`/api/conversations/${conversation.id}/draft`)
        .set('Authorization', `Bearer ${agent.token}`)
        .send({}),
      request(app)
        .post(`/api/conversations/${conversation.id}/draft`)
        .set('Authorization', `Bearer ${agent.token}`)
        .send({}),
    ]);

    const pending = db.__drafts.filter((draft) => draft.status === 'PENDING');
    expect(pending).toHaveLength(1);
  });

  it('rejects customer messages on a resolved conversation', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);
    const conversation = await createConversation(app, customer.token);
    await request(app)
      .patch(`/api/conversations/${conversation.id}/status`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ status: 'RESOLVED' });

    const response = await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Still here', clientMessageId: 'after-resolve' });

    expect(response.status).toBe(409);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('CONFLICT');
  });

  it('does not keep a knowledge-base document when chunk embeddings are missing', async () => {
    const runtime = createFakeAiRuntime();
    runtime.embeddings.embed = async (texts) => texts.slice(0, -1).map((text) => hashEmbed(text));
    app = createApp(db, undefined, runtime);
    const agent = await createAgentAndLogin(app, db);

    const response = await request(app)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ title: 'Refund Policy', content: REFUND_POLICY.repeat(8) });

    expect(response.status).toBe(502);
    expect(db.__kbDocuments).toHaveLength(0);
    expect(db.__kbChunks).toHaveLength(0);
  });

  it('stores the provided knowledge-base source string', async () => {
    const agent = await createAgentAndLogin(app, db);
    const response = await request(app)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({
        title: 'Refund Policy',
        sourceType: 'URL',
        source: 'https://example.com/policy',
        content: REFUND_POLICY,
      });

    expect(response.status).toBe(201);
    const document = CreateKbDocumentResponseSchema.parse(response.body).document;
    expect(document.source).toBe('https://example.com/policy');
    expect(document.sourceType).toBe('URL');
  });

  it('accepts a max-length multibyte knowledge-base document', async () => {
    const agent = await createAgentAndLogin(app, db);
    const content = '字'.repeat(100_000);
    const response = await request(app)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ title: 'Unicode policy', content });

    expect(response.status).not.toBe(413);
    expect([201, 400]).toContain(response.status);
  });

  it('rejects an empty caseIds array instead of running every case', async () => {
    const agent = await createAgentAndLogin(app, db);
    await seedRefundDocument(db);
    await request(app)
      .post('/api/evals/cases')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({
        name: 'Refund window',
        question: 'Can I get a refund within 14 days if I have the receipt?',
        expectedBehavior: 'ANSWER',
        expectedDocTitle: 'Refund Policy',
        expectedKeyPoints: ['14 days'],
      });

    const response = await request(app)
      .post('/api/evals/runs')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ caseIds: [] });

    expect(response.status).toBe(400);
  });

  it('keeps historical eval results after the source case is deleted', async () => {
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
        expectedKeyPoints: ['14 days'],
      });
    const evalCase = CreateEvalCaseResponseSchema.parse(created.body).case;
    const ran = await request(app)
      .post('/api/evals/runs')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ caseIds: [evalCase.id] });
    const run = CreateEvalRunResponseSchema.parse(ran.body).run;

    await request(app)
      .delete(`/api/evals/cases/${evalCase.id}`)
      .set('Authorization', `Bearer ${agent.token}`);

    const detail = await request(app)
      .get(`/api/evals/runs/${run.id}`)
      .set('Authorization', `Bearer ${agent.token}`);
    expect(detail.status).toBe(200);
    expect(EvalRunDetailResponseSchema.parse(detail.body).run.results).toHaveLength(1);
    expect(EvalRunDetailResponseSchema.parse(detail.body).run.results[0]?.caseName).toBe(
      'Refund window',
    );
  });
});

async function seedRefundConversation(
  app: ReturnType<typeof createApp>,
  db: MemoryPrisma,
) {
  const customer = await registerCustomer(app, 'casey@example.com');
  const agent = await createAgentAndLogin(app, db);
  await request(app)
    .post('/api/kb/documents')
    .set('Authorization', `Bearer ${agent.token}`)
    .send({ title: 'Refund Policy', content: REFUND_POLICY });
  const conversation = await createConversation(app, customer.token);
  return { customer, agent, conversation };
}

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
  const { persistChunkEmbedding } = await import('../lib/kb.js');
  await persistChunkEmbedding(db, chunk.id, hashEmbed(REFUND_POLICY));
}

async function registerCustomer(
  app: ReturnType<typeof createApp>,
  email: string,
): Promise<{ token: string; userId: string }> {
  const response = await request(app).post('/api/auth/register').send({
    email,
    password: 'password123',
    name: 'Customer',
  });
  return {
    token: response.body.token as string,
    userId: response.body.user.id as string,
  };
}

async function createAgentAndLogin(
  app: ReturnType<typeof createApp>,
  db: MemoryPrisma,
): Promise<{ token: string; userId: string }> {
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
  return {
    token: response.body.token as string,
    userId: response.body.user.id as string,
  };
}

async function createConversation(
  app: ReturnType<typeof createApp>,
  token: string,
): Promise<{ id: string; customerId: string }> {
  const response = await request(app)
    .post('/api/conversations')
    .set('Authorization', `Bearer ${token}`)
    .send({
      subject: 'Refund question',
      initialMessage: {
        body: 'Can I get a refund if I still have the receipt?',
        clientMessageId: 'refund-1',
      },
    });
  return {
    id: response.body.conversation.id as string,
    customerId: response.body.conversation.customerId as string,
  };
}
