import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { GenerateDraftResponseSchema } from '@resolveai/shared';
import { createApp } from '../app.js';
import { hashPassword } from '../lib/auth.js';
import { createFakeAiRuntime } from '../lib/rag/fake.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

const REFUND_POLICY =
  'Customers may request a refund within 14 days of delivery if they still have the original receipt. Refunds return to the original payment method within 5 business days.';

describe('qa repro', () => {
  let db: MemoryPrisma;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createMemoryPrisma();
    app = createApp(db, undefined, createFakeAiRuntime());
  });

  it('does not leave a PENDING draft after a customer message arrives mid-generation', async () => {
    let release: (() => void) | undefined;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    let started: (() => void) | undefined;
    const generateStarted = new Promise<void>((resolve) => {
      started = resolve;
    });

    app = createApp(
      db,
      undefined,
      createFakeAiRuntime({
        generate: async () => {
          started?.();
          await blocked;
          return {
            draftReply: 'Refunds are available within 14 days with a receipt.',
            citations: [],
            confidence: 0.9,
            needsHuman: false,
            refusalReason: null,
          };
        },
      }),
    );

    const { agent, customer, conversation } = await seedRefundConversation(app, db);
    const generatePromise = request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({})
      .then((response) => response);

    await generateStarted;
    const followup = await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Also, can I exchange it?', clientMessageId: 'mid-gen' });
    expect(followup.status).toBe(201);
    release?.();

    const generated = await generatePromise;
    expect(generated.status).toBe(201);
    const draft = GenerateDraftResponseSchema.parse(generated.body).draft;
    const pending = db.__drafts.filter((row) => row.status === 'PENDING');
    expect(pending).toHaveLength(0);
    expect(draft.status).toBe('STALE');
  }, 15000);

  it('does not accept a customer message that races a resolve', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);
    const conversation = await createConversation(app, customer.token);

    const originalUpdate = db.conversation.update.bind(db.conversation);
    let release: (() => void) | undefined;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    let resolveStarted: (() => void) | undefined;
    const updateStarted = new Promise<void>((resolve) => {
      resolveStarted = resolve;
    });
    db.conversation.update = (async (args: { data: { status?: string } }) => {
      if (args.data.status === 'RESOLVED') {
        resolveStarted?.();
        await blocked;
      }
      return originalUpdate(args as Parameters<typeof originalUpdate>[0]);
    }) as unknown as typeof db.conversation.update;

    const resolvePromise = request(app)
      .patch(`/api/conversations/${conversation.id}/status`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ status: 'RESOLVED' })
      .then((response) => response);

    await updateStarted;
    const messagePromise = request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Still here', clientMessageId: 'race-resolve' })
      .then((response) => response);

    await new Promise((resolve) => setTimeout(resolve, 30));
    release?.();

    const resolved = await resolvePromise;
    const message = await messagePromise;
    const stored = await db.conversation.findUnique({
      where: { id: conversation.id },
    });
    expect(resolved.status).toBe(200);
    expect(stored?.status).toBe('RESOLVED');
    expect(message.status).toBe(409);
    expect(
      db.__messages.some((row) => row.clientMessageId === 'race-resolve'),
    ).toBe(false);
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
