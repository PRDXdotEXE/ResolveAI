import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  ApiErrorSchema,
  ApproveDraftResponseSchema,
  CreateKbDocumentResponseSchema,
  EditAndSendDraftResponseSchema,
  GenerateDraftResponseSchema,
  RejectDraftResponseSchema,
  LearningInsightsResponseSchema,
  ReplyExampleListResponseSchema,
  UpdateReplyExampleResponseSchema,
} from '@resolveai/shared';
import { createApp } from '../app.js';
import { hashPassword } from '../lib/auth.js';
import { labelReviewedDraft } from '../lib/learning.js';
import { createFakeAiRuntime } from '../lib/rag/fake.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

const REFUND_POLICY =
  'Customers may request a refund within 14 days of delivery if they still have the original receipt. Refunds return to the original payment method within 5 business days.';

describe('learning from agent edits', () => {
  let db: MemoryPrisma;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createMemoryPrisma();
    app = createApp(db, undefined, createFakeAiRuntime());
  });

  it('records an approved draft as a NONE example without needing a valid label payload', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const draft = await generateDraft(app, agent.token, conversation.id);

    const approved = await request(app)
      .post(`/api/drafts/${draft.id}/approve`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    expect(approved.status).toBe(200);
    ApproveDraftResponseSchema.parse(approved.body);

    const example = await waitForExample(app, agent.token, draft.id);
    expect(example.outcome).toBe('APPROVED');
    expect(example.category).toBe('NONE');
    expect(example.sentReply).toBeTruthy();
    expect(example.changeRatio).toBe(0);
    expect(db.__replyExamples).toHaveLength(1);
    expect(db.__replyExamples[0]?.questionEmbedding).toHaveLength(768);
  });

  it('labels an edited draft from the fake runtime', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const draft = await generateDraft(app, agent.token, conversation.id);

    const edited = await request(app)
      .post(`/api/drafts/${draft.id}/edit-and-send`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({
        editedBody:
          'Yes, you can request a refund within 14 days with your receipt.',
      });
    expect(edited.status).toBe(200);
    EditAndSendDraftResponseSchema.parse(edited.body);

    const example = await waitForExample(app, agent.token, draft.id);
    expect(example.outcome).toBe('EDITED');
    expect(example.category).toBe('MISSING_INFO');
    expect(example.lesson).toMatch(/policy detail/i);
    expect(example.sentReply).toContain('14 days');
    expect(example.changeRatio).toBeGreaterThan(0);
  });

  it('stores the optional reject reason and leaves sentReply empty', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const draft = await generateDraft(app, agent.token, conversation.id);

    const rejected = await request(app)
      .post(`/api/drafts/${draft.id}/reject`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ reason: 'Wrong tone' });
    expect(rejected.status).toBe(200);
    expect(RejectDraftResponseSchema.parse(rejected.body).draft.status).toBe(
      'REJECTED',
    );

    const example = await waitForExample(app, agent.token, draft.id);
    expect(example.outcome).toBe('REJECTED');
    expect(example.sentReply).toBeNull();
    expect(example.rejectReason).toBe('Wrong tone');
    expect(example.category).toBe('TONE');
    expect(example.changeRatio).toBe(1);
  });

  it('still rejects when no reason is sent', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const draft = await generateDraft(app, agent.token, conversation.id);

    const rejected = await request(app)
      .post(`/api/drafts/${draft.id}/reject`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    expect(rejected.status).toBe(200);

    const example = await waitForExample(app, agent.token, draft.id);
    expect(example.rejectReason).toBeNull();
    expect(example.sentReply).toBeNull();
  });

  it('does not treat a model refusal as the agent reject reason', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);
    await request(app)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ title: 'Refund Policy', content: REFUND_POLICY });
    const conversation = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({
        subject: 'Out of scope',
        initialMessage: {
          body: 'What is the weather on Mars tomorrow?',
          clientMessageId: 'mars-reject-1',
        },
      });
    const draft = await generateDraft(
      app,
      agent.token,
      conversation.body.conversation.id as string,
    );
    expect(draft.needsHuman).toBe(true);
    expect(draft.refusalReason).toBeTruthy();

    const rejected = await request(app)
      .post(`/api/drafts/${draft.id}/reject`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    expect(rejected.status).toBe(200);

    const example = await waitForExample(app, agent.token, draft.id);
    expect(example.rejectReason).toBeNull();
    expect(example.sentReply).toBeNull();
  });

  it('upserts one example when labeling runs twice', async () => {
    const runtime = createFakeAiRuntime();
    app = createApp(db, undefined, runtime);
    const { agent, conversation } = await seedRefundConversation(app, db);
    const draft = await generateDraft(app, agent.token, conversation.id);

    await request(app)
      .post(`/api/drafts/${draft.id}/edit-and-send`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ editedBody: 'Refunds are available within 14 days with a receipt.' });

    await waitForExample(app, agent.token, draft.id);
    await labelReviewedDraft(db, runtime, draft.id);
    await labelReviewedDraft(db, runtime, draft.id);

    expect(db.__replyExamples.filter((row) => row.draftId === draft.id)).toHaveLength(
      1,
    );
  });

  it('falls back when Gemini returns invalid JSON and still records the example', async () => {
    const runtime = createFakeAiRuntime({
      generate: (prompt) => {
        if (prompt.includes('REPLY_EXAMPLE_LABEL')) {
          return 'not-json';
        }
        return groundedDraft(prompt);
      },
    });
    app = createApp(db, undefined, runtime);
    const { agent, conversation } = await seedRefundConversation(app, db);
    const draft = await generateDraft(app, agent.token, conversation.id);

    const edited = await request(app)
      .post(`/api/drafts/${draft.id}/edit-and-send`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ editedBody: 'Please use the 14-day refund window.' });
    expect(edited.status).toBe(200);

    const example = await waitForExample(app, agent.token, draft.id);
    expect(example.category).toBe('NONE');
    expect(example.lesson).toBeNull();
  });

  it('does not block edit-and-send when labeling times out', async () => {
    const runtime = createFakeAiRuntime({
      timeoutMs: 40,
      generate: (prompt, signal) => {
        if (!prompt.includes('REPLY_EXAMPLE_LABEL')) {
          return groundedDraft(prompt);
        }
        return new Promise((_resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error('labeling should have aborted'));
          }, 1_000);
          signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            const error = new Error('Aborted');
            error.name = 'AbortError';
            reject(error);
          });
        });
      },
    });
    app = createApp(db, undefined, runtime);
    const { agent, conversation } = await seedRefundConversation(app, db);
    const draft = await generateDraft(app, agent.token, conversation.id);

    const started = Date.now();
    const edited = await request(app)
      .post(`/api/drafts/${draft.id}/edit-and-send`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ editedBody: 'Refunds take 5 business days after warehouse confirmation.' });
    const elapsed = Date.now() - started;

    expect(edited.status).toBe(200);
    expect(elapsed).toBeLessThan(400);

    const example = await waitForExample(app, agent.token, draft.id);
    expect(example.outcome).toBe('EDITED');
    expect(example.category).toBe('NONE');
  });

  it('lets agents list examples and blocks customers', async () => {
    const { agent, customer, conversation } = await seedRefundConversation(app, db);
    const draft = await generateDraft(app, agent.token, conversation.id);
    await request(app)
      .post(`/api/drafts/${draft.id}/approve`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    await waitForExample(app, agent.token, draft.id);

    const listed = await request(app)
      .get('/api/learning/examples')
      .set('Authorization', `Bearer ${agent.token}`);
    expect(listed.status).toBe(200);
    expect(ReplyExampleListResponseSchema.parse(listed.body).examples).toHaveLength(1);

    const forbidden = await request(app)
      .get('/api/learning/examples')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(forbidden.status).toBe(403);
    expect(ApiErrorSchema.parse(forbidden.body).error.code).toBe('FORBIDDEN');
  });

  it('lets only admins toggle whether an example is active', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const draft = await generateDraft(app, agent.token, conversation.id);
    await request(app)
      .post(`/api/drafts/${draft.id}/approve`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const example = await waitForExample(app, agent.token, draft.id);

    const agentPatch = await request(app)
      .patch(`/api/learning/examples/${example.id}`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ active: false });
    expect(agentPatch.status).toBe(403);

    const admin = await createAdminAndLogin(app, db);
    const patched = await request(app)
      .patch(`/api/learning/examples/${example.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ active: false });
    expect(patched.status).toBe(200);
    expect(UpdateReplyExampleResponseSchema.parse(patched.body).example.active).toBe(
      false,
    );
  });

  it('returns empty insights when no examples exist', async () => {
    const agent = await createAgentAndLogin(app, db);
    const response = await request(app)
      .get('/api/learning/insights')
      .set('Authorization', `Bearer ${agent.token}`);
    expect(response.status).toBe(200);
    const insights = LearningInsightsResponseSchema.parse(response.body).insights;
    expect(insights.total).toBe(0);
    expect(insights.rates).toEqual({ approval: 0, edit: 0, reject: 0 });
    expect(insights.avgEditChangeRatio).toBeNull();
    expect(insights.categories).toEqual([]);
    expect(insights.lessons).toEqual([]);
    expect(insights.rejectReasons).toEqual([]);
  });

  it('computes outcome rates, edit change, categories, and reject reasons', async () => {
    const { agent, customer, conversation } = await seedRefundConversation(app, db);
    const approvedDraft = await generateDraft(app, agent.token, conversation.id);
    await request(app)
      .post(`/api/drafts/${approvedDraft.id}/approve`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    await waitForExample(app, agent.token, approvedDraft.id);

    const editConversation = await createConversation(app, customer.token, {
      body: 'Can I get a refund if I still have the receipt?',
      clientMessageId: 'refund-edit',
    });
    const editedDraft = await generateDraft(app, agent.token, editConversation.id);
    await request(app)
      .post(`/api/drafts/${editedDraft.id}/edit-and-send`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({
        editedBody: 'Yes, you can request a refund within 14 days with your receipt.',
      });
    const edited = await waitForExample(app, agent.token, editedDraft.id);

    const rejectConversation = await createConversation(app, customer.token, {
      body: 'Can I get a refund if I still have the receipt?',
      clientMessageId: 'refund-reject',
    });
    const rejectedDraft = await generateDraft(app, agent.token, rejectConversation.id);
    await request(app)
      .post(`/api/drafts/${rejectedDraft.id}/reject`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ reason: 'Wrong tone' });
    await waitForExample(app, agent.token, rejectedDraft.id);

    const response = await request(app)
      .get('/api/learning/insights')
      .query({ range: 'all' })
      .set('Authorization', `Bearer ${agent.token}`);
    expect(response.status).toBe(200);
    const insights = LearningInsightsResponseSchema.parse(response.body).insights;
    expect(insights.total).toBe(3);
    expect(insights.outcomes).toEqual({ approved: 1, edited: 1, rejected: 1 });
    expect(insights.rates.approval).toBeCloseTo(1 / 3);
    expect(insights.rates.edit).toBeCloseTo(1 / 3);
    expect(insights.rates.reject).toBeCloseTo(1 / 3);
    expect(insights.avgEditChangeRatio).toBeCloseTo(edited.changeRatio);
    expect(insights.categories.some((row) => row.category === 'MISSING_INFO')).toBe(
      true,
    );
    expect(insights.rejectReasons[0]).toEqual({ reason: 'Wrong tone', count: 1 });
    expect(insights.daily.length).toBeGreaterThan(0);
  });

  it('excludes examples outside the selected range', async () => {
    const agent = await createAgentAndLogin(app, db);
    db.__replyExamples.push({
      id: 'old-example',
      draftId: 'old-draft',
      conversationId: 'old-conv',
      customerMessage: 'Old question',
      sentReply: 'Old reply',
      outcome: 'APPROVED',
      category: 'NONE',
      lesson: null,
      rejectReason: null,
      changeRatio: 0,
      questionEmbedding: null,
      active: true,
      labeledAt: new Date('2026-01-01T00:00:00.000Z'),
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
    });

    const recent = await request(app)
      .get('/api/learning/insights')
      .query({ range: '7d' })
      .set('Authorization', `Bearer ${agent.token}`);
    expect(LearningInsightsResponseSchema.parse(recent.body).insights.total).toBe(0);

    const all = await request(app)
      .get('/api/learning/insights')
      .query({ range: 'all' })
      .set('Authorization', `Bearer ${agent.token}`);
    expect(LearningInsightsResponseSchema.parse(all.body).insights.total).toBe(1);
  });

  it('blocks customers from reading insights', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const response = await request(app)
      .get('/api/learning/insights')
      .set('Authorization', `Bearer ${customer.token}`);
    expect(response.status).toBe(403);
  });

  it('filters examples by outcome, category, and active flag', async () => {
    const { agent, customer, conversation } = await seedRefundConversation(app, db);
    const approvedDraft = await generateDraft(app, agent.token, conversation.id);
    await request(app)
      .post(`/api/drafts/${approvedDraft.id}/approve`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    await waitForExample(app, agent.token, approvedDraft.id);

    const rejectConversation = await createConversation(app, customer.token, {
      body: 'Can I get a refund if I still have the receipt?',
      clientMessageId: 'refund-reject-filter',
    });
    const rejectedDraft = await generateDraft(app, agent.token, rejectConversation.id);
    await request(app)
      .post(`/api/drafts/${rejectedDraft.id}/reject`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ reason: 'Wrong tone' });
    const rejected = await waitForExample(app, agent.token, rejectedDraft.id);

    const rejectedOnly = await request(app)
      .get('/api/learning/examples')
      .query({ outcome: 'REJECTED' })
      .set('Authorization', `Bearer ${agent.token}`);
    const rejectedBody = ReplyExampleListResponseSchema.parse(rejectedOnly.body);
    expect(rejectedBody.examples).toHaveLength(1);
    expect(rejectedBody.examples[0]?.id).toBe(rejected.id);
    expect(rejectedBody.examples[0]?.originalDraft.length).toBeGreaterThan(0);

    const toneOnly = await request(app)
      .get('/api/learning/examples')
      .query({ category: 'TONE' })
      .set('Authorization', `Bearer ${agent.token}`);
    expect(ReplyExampleListResponseSchema.parse(toneOnly.body).examples).toHaveLength(1);

    const admin = await createAdminAndLogin(app, db);
    await request(app)
      .patch(`/api/learning/examples/${rejected.id}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ active: false });

    const activeOnly = await request(app)
      .get('/api/learning/examples')
      .query({ active: 'true' })
      .set('Authorization', `Bearer ${agent.token}`);
    expect(
      ReplyExampleListResponseSchema.parse(activeOnly.body).examples.every(
        (example) => example.active,
      ),
    ).toBe(true);
  });
});

async function waitForExample(
  app: ReturnType<typeof createApp>,
  token: string,
  draftId: string,
) {
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    const listed = await request(app)
      .get('/api/learning/examples')
      .set('Authorization', `Bearer ${token}`);
    if (listed.status === 200) {
      const body = ReplyExampleListResponseSchema.parse(listed.body);
      const match = body.examples.find((example) => example.draftId === draftId);
      if (match) {
        return match;
      }
    }
    await delay(20);
  }
  throw new Error(`Timed out waiting for reply example for draft ${draftId}`);
}

function groundedDraft(prompt: string): unknown {
  const chunkId =
    [...prompt.matchAll(/id=([A-Za-z0-9_:-]+)/g)].map((match) => match[1] ?? '')[0] ??
    'chunk';
  return {
    draftReply: `Thanks for reaching out. Based on our support policy, I can help with this request [${chunkId}].`,
    citations: [
      {
        chunkId,
        documentTitle: 'Refund Policy',
        excerpt: 'Relevant support policy excerpt.',
      },
    ],
    confidence: 0.82,
    needsHuman: false,
    refusalReason: null,
  };
}

async function generateDraft(
  app: ReturnType<typeof createApp>,
  token: string,
  conversationId: string,
) {
  const generated = await request(app)
    .post(`/api/conversations/${conversationId}/draft`)
    .set('Authorization', `Bearer ${token}`)
    .send({});
  expect(generated.status).toBe(201);
  return GenerateDraftResponseSchema.parse(generated.body).draft;
}

async function seedRefundConversation(
  app: ReturnType<typeof createApp>,
  db: MemoryPrisma,
) {
  const customer = await registerCustomer(app, 'casey@example.com');
  const agent = await createAgentAndLogin(app, db);
  const uploaded = await request(app)
    .post('/api/kb/documents')
    .set('Authorization', `Bearer ${agent.token}`)
    .send({ title: 'Refund Policy', content: REFUND_POLICY });
  CreateKbDocumentResponseSchema.parse(uploaded.body);

  const conversation = await request(app)
    .post('/api/conversations')
    .set('Authorization', `Bearer ${customer.token}`)
    .send({
      subject: 'Refund question',
      initialMessage: {
        body: 'Can I get a refund if I still have the receipt?',
        clientMessageId: 'refund-1',
      },
    });

  return {
    customer,
    agent,
    conversation: { id: conversation.body.conversation.id as string },
  };
}

async function createConversation(
  app: ReturnType<typeof createApp>,
  token: string,
  initialMessage: { body: string; clientMessageId: string },
): Promise<{ id: string }> {
  const response = await request(app)
    .post('/api/conversations')
    .set('Authorization', `Bearer ${token}`)
    .send({
      subject: 'Refund question',
      initialMessage,
    });
  return { id: response.body.conversation.id as string };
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
  return createStaffAndLogin(app, db, 'agent@example.com', 'AGENT');
}

async function createAdminAndLogin(
  app: ReturnType<typeof createApp>,
  db: MemoryPrisma,
): Promise<{ token: string; userId: string }> {
  return createStaffAndLogin(app, db, 'admin@example.com', 'ADMIN');
}

async function createStaffAndLogin(
  app: ReturnType<typeof createApp>,
  db: MemoryPrisma,
  email: string,
  role: 'AGENT' | 'ADMIN',
): Promise<{ token: string; userId: string }> {
  const existing = db.__users.find((user) => user.email === email);
  if (!existing) {
    await db.user.create({
      data: {
        email,
        name: role === 'ADMIN' ? 'Admin' : 'Agent',
        passwordHash: await hashPassword('password123'),
        role,
      },
    });
  }

  const response = await request(app).post('/api/auth/login').send({
    email,
    password: 'password123',
  });

  return {
    token: response.body.token as string,
    userId: response.body.user.id as string,
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}
