import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { io as ioClient, type Socket } from 'socket.io-client';
import {
  ApiErrorSchema,
  ApproveDraftResponseSchema,
  CreateKbDocumentResponseSchema,
  DraftListResponseSchema,
  DraftReadyEventSchema,
  DraftStaleEventSchema,
  EditAndSendDraftResponseSchema,
  GenerateDraftResponseSchema,
  RejectDraftResponseSchema,
  type ClientToServerEvents,
  type ServerToClientEvents,
} from '@resolveai/shared';
import { createApp } from '../app.js';
import { hashPassword } from '../lib/auth.js';
import { createFakeAiRuntime } from '../lib/rag/fake.js';
import { createRealtimeServer, type RealtimeServer } from '../server.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

const REFUND_POLICY =
  'Customers may request a refund within 14 days of delivery if they still have the original receipt. Refunds return to the original payment method within 5 business days.';

describe('AI drafts API', () => {
  let db: MemoryPrisma;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createMemoryPrisma();
    app = createApp(db, undefined, createFakeAiRuntime());
  });

  it('generates a grounded draft from retrieved refund chunks', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);

    const response = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});

    expect(response.status).toBe(201);
    const draft = GenerateDraftResponseSchema.parse(response.body).draft;
    expect(draft.status).toBe('PENDING');
    expect(draft.grounded).toBe(true);
    expect(draft.citations.length).toBeGreaterThan(0);
    expect(draft.needsHuman).toBe(false);
    expect(db.__drafts).toHaveLength(1);
  });

  it('short-circuits to a refusal when no chunk meets the similarity threshold', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);
    await request(app)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ title: 'Refund Policy', content: REFUND_POLICY });

    const conversation = await createConversation(app, customer.token, {
      body: 'Do you offer gift wrapping and a handwritten note with this order?',
      clientMessageId: 'mars-1',
    });

    const response = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});

    expect(response.status).toBe(201);
    const draft = GenerateDraftResponseSchema.parse(response.body).draft;
    expect(draft.needsHuman).toBe(true);
    expect(draft.grounded).toBe(false);
    expect(draft.citations).toEqual([]);
    expect(draft.refusalReason).toMatch(/similarity threshold/i);
    expect(draft.confidence ?? 1).toBeLessThan(0.35);
  });

  it('refuses fabricated citation ids from the model', async () => {
    const runtime = createFakeAiRuntime({
      generate: () => ({
        draftReply: 'Here is an invented policy.',
        citations: [
          {
            chunkId: 'not-a-real-chunk',
            documentTitle: 'Fake',
            excerpt: 'Fake excerpt',
          },
        ],
        confidence: 0.95,
        needsHuman: false,
        refusalReason: null,
      }),
    });
    app = createApp(db, undefined, runtime);
    const { agent, conversation } = await seedRefundConversation(app, db);

    const response = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});

    const draft = GenerateDraftResponseSchema.parse(response.body).draft;
    expect(draft.needsHuman).toBe(true);
    expect(draft.citations).toEqual([]);
    expect(draft.refusalReason).toMatch(/not retrieved/i);
  });

  it('marks an existing pending draft stale when a new draft is generated', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);

    const first = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const second = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const listed = await request(app)
      .get(`/api/conversations/${conversation.id}/drafts`)
      .set('Authorization', `Bearer ${agent.token}`);
    const drafts = DraftListResponseSchema.parse(listed.body).drafts;
    expect(drafts[0]?.status).toBe('PENDING');
    expect(drafts[1]?.status).toBe('STALE');
  });

  it('marks pending drafts stale when the customer sends a new message', async () => {
    const { agent, customer, conversation } = await seedRefundConversation(app, db);
    const generated = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const draftId = GenerateDraftResponseSchema.parse(generated.body).draft.id;

    await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Also, can I exchange it?', clientMessageId: 'cust-2' });

    const listed = await request(app)
      .get(`/api/conversations/${conversation.id}/drafts`)
      .set('Authorization', `Bearer ${agent.token}`);
    const drafts = DraftListResponseSchema.parse(listed.body).drafts;
    expect(drafts.find((draft) => draft.id === draftId)?.status).toBe('STALE');

    const approve = await request(app)
      .post(`/api/drafts/${draftId}/approve`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    expect(approve.status).toBe(409);
    expect(ApiErrorSchema.parse(approve.body).error.code).toBe('CONFLICT');
  });

  it('approves a pending draft and sends the body as an agent message', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const generated = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const draft = GenerateDraftResponseSchema.parse(generated.body).draft;

    const approved = await request(app)
      .post(`/api/drafts/${draft.id}/approve`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});

    expect(approved.status).toBe(200);
    const body = ApproveDraftResponseSchema.parse(approved.body);
    expect(body.draft.status).toBe('APPROVED');
    expect(body.draft.citations).toEqual(draft.citations);
    expect(body.draft.draftText).toBe(draft.draftText);
    expect(body.message.body).not.toMatch(/\[[A-Za-z0-9_-]{8,}\]/);
    expect(body.message.body).toContain('Based on our support policy');
    expect(body.draft.finalText).toBe(body.message.body);
    expect(body.message.senderId).toBe(agent.userId);

    const again = await request(app)
      .post(`/api/drafts/${draft.id}/approve`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    expect(again.status).toBe(409);
  });

  it('strips raw chunk ids from an edited reply while keeping citation json', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const generated = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const draft = GenerateDraftResponseSchema.parse(generated.body).draft;
    const chunkId = draft.citations[0]?.chunkId ?? 'missing-chunk';

    const edited = await request(app)
      .post(`/api/drafts/${draft.id}/edit-and-send`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({
        editedBody: `Yes, you can request a refund within 14 days [${chunkId}].`,
      });

    expect(edited.status).toBe(200);
    const body = EditAndSendDraftResponseSchema.parse(edited.body);
    expect(body.draft.status).toBe('EDITED');
    expect(body.draft.citations).toEqual(draft.citations);
    expect(body.message.body).toBe(
      'Yes, you can request a refund within 14 days.',
    );
    expect(body.message.body).not.toContain(chunkId);
  });

  it('edits and sends a pending draft while recording the edit summary', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const generated = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const draft = GenerateDraftResponseSchema.parse(generated.body).draft;

    const edited = await request(app)
      .post(`/api/drafts/${draft.id}/edit-and-send`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({
        editedBody: 'Yes, you can request a refund within 14 days with your receipt.',
      });

    expect(edited.status).toBe(200);
    const body = EditAndSendDraftResponseSchema.parse(edited.body);
    expect(body.draft.status).toBe('EDITED');
    expect(body.draft.finalText).toContain('14 days');
    expect(body.draft.citations).toEqual(draft.citations);
    expect(body.draft.editSummary?.levenshtein).toBeGreaterThan(0);
    expect(body.message.body).toContain('14 days');
  });

  it('rejects a pending draft without sending a customer-visible message', async () => {
    const { agent, conversation } = await seedRefundConversation(app, db);
    const generated = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const draft = GenerateDraftResponseSchema.parse(generated.body).draft;
    const before = db.__messages.length;

    const rejected = await request(app)
      .post(`/api/drafts/${draft.id}/reject`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ reason: 'Tone is off' });

    expect(rejected.status).toBe(200);
    expect(RejectDraftResponseSchema.parse(rejected.body).draft.status).toBe(
      'REJECTED',
    );
    expect(db.__messages).toHaveLength(before);
  });

  it('returns 502 when the AI provider fails and does not send a customer message', async () => {
    const runtime = createFakeAiRuntime({
      generate: () => {
        throw new Error('gemini unavailable');
      },
    });
    app = createApp(db, undefined, runtime);
    const { agent, conversation } = await seedRefundConversation(app, db);
    const before = db.__messages.length;

    const response = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});

    expect(response.status).toBe(502);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('AI_PROVIDER_ERROR');
    expect(db.__messages).toHaveLength(before);
    expect(db.__drafts).toHaveLength(0);
  });

  it('returns 504 when draft generation exceeds the AI timeout', async () => {
    const runtime = createFakeAiRuntime({
      timeoutMs: 30,
      generate: (_prompt, signal) =>
        new Promise((_resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error('should have aborted'));
          }, 1_000);
          signal?.addEventListener('abort', () => {
            clearTimeout(timer);
            const error = new Error('Aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    });
    app = createApp(db, undefined, runtime);
    const { agent, conversation } = await seedRefundConversation(app, db);

    const response = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});

    expect(response.status).toBe(504);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('AI_TIMEOUT');
  });

  it('rate limits draft generation per agent', async () => {
    app = createApp(
      db,
      undefined,
      createFakeAiRuntime({ draftRateLimit: { limit: 1, windowMs: 60_000 } }),
    );
    const { agent, conversation } = await seedRefundConversation(app, db);

    const first = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    const second = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});

    expect(first.status).toBe(201);
    expect(second.status).toBe(429);
    expect(ApiErrorSchema.parse(second.body).error.code).toBe('RATE_LIMITED');
    expect(second.headers['retry-after']).toBeTruthy();
  });

  it('blocks customers from generating drafts', async () => {
    const { customer, conversation } = await seedRefundConversation(app, db);
    const response = await request(app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({});
    expect(response.status).toBe(403);
  });
});

describe('draft socket events', () => {
  let db: MemoryPrisma;
  let realtime: RealtimeServer;
  let url: string;
  const sockets: Array<Socket<ServerToClientEvents, ClientToServerEvents>> = [];

  beforeEach(async () => {
    db = createMemoryPrisma();
    realtime = createRealtimeServer(db, createFakeAiRuntime());
    const port = await listen(realtime);
    url = `http://127.0.0.1:${port}`;
  });

  afterEach(async () => {
    for (const socket of sockets) {
      socket.removeAllListeners();
      socket.disconnect();
    }
    sockets.length = 0;
    await closeRealtime(realtime);
  });

  it('broadcasts draft:ready and draft:stale to the agents room', async () => {
    const customer = await registerCustomer(realtime.app, 'casey@example.com');
    const agent = await createAgentAndLogin(realtime.app, db);
    await request(realtime.app)
      .post('/api/kb/documents')
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ title: 'Refund Policy', content: REFUND_POLICY });
    const conversation = await createConversation(realtime.app, customer.token, {
      body: 'Can I get a refund with my receipt?',
      clientMessageId: 'sock-1',
    });

    const agentSocket = await connectAuthed(url, agent.token, sockets);
    const ready = waitForEvent(agentSocket, 'draft:ready');

    const generated = await request(realtime.app)
      .post(`/api/conversations/${conversation.id}/draft`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({});
    expect(generated.status).toBe(201);
    expect(DraftReadyEventSchema.parse(await ready).draft.status).toBe('PENDING');

    const stale = waitForEvent(agentSocket, 'draft:stale');
    await request(realtime.app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'One more question', clientMessageId: 'sock-2' });

    const stalePayload = DraftStaleEventSchema.parse(await stale);
    expect(stalePayload.conversationId).toBe(conversation.id);
    expect(stalePayload.drafts[0]?.status).toBe('STALE');
  });
});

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

  const conversation = await createConversation(app, customer.token, {
    body: 'Can I get a refund if I still have the receipt?',
    clientMessageId: 'refund-1',
  });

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
  const existing = db.__users.find((user) => user.email === 'agent@example.com');
  if (!existing) {
    await db.user.create({
      data: {
        email: 'agent@example.com',
        name: 'Agent',
        passwordHash: await hashPassword('password123'),
        role: 'AGENT',
      },
    });
  }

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

async function listen(realtime: RealtimeServer): Promise<number> {
  await new Promise<void>((resolve) => {
    realtime.httpServer.listen(0, '127.0.0.1', () => resolve());
  });
  const address = realtime.httpServer.address();
  if (!address || typeof address === 'string') {
    throw new Error('Failed to bind ephemeral port');
  }
  return (address as AddressInfo).port;
}

async function closeRealtime(realtime: RealtimeServer): Promise<void> {
  await new Promise<void>((resolve) => {
    realtime.io.close(() => resolve());
  });
  if (realtime.httpServer.listening) {
    await new Promise<void>((resolve, reject) => {
      realtime.httpServer.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function connectAuthed(
  url: string,
  token: string,
  sockets: Array<Socket<ServerToClientEvents, ClientToServerEvents>>,
): Promise<Socket<ServerToClientEvents, ClientToServerEvents>> {
  const socket = ioClient(url, {
    transports: ['websocket'],
    forceNew: true,
    auth: { token },
  });
  sockets.push(socket);
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Socket connect timed out')), 4000);
    socket.on('connect', () => {
      clearTimeout(timer);
      resolve();
    });
    socket.on('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });
  return socket;
}

function waitForEvent<Event extends keyof ServerToClientEvents>(
  socket: Socket<ServerToClientEvents, ClientToServerEvents>,
  event: Event,
): Promise<Parameters<ServerToClientEvents[Event]>[0]> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ${String(event)}`)),
      4000,
    );
    socket.once(event, ((payload: Parameters<ServerToClientEvents[Event]>[0]) => {
      clearTimeout(timer);
      resolve(payload);
    }) as never);
  });
}
