import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import {
  ApiErrorSchema,
  ConversationDetailResponseSchema,
  ConversationListResponseSchema,
  CreateConversationResponseSchema,
  CreateMessageResponseSchema,
} from '@resolveai/shared';
import { createApp } from '../app.js';
import { hashPassword } from '../lib/auth.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

describe('conversations API', () => {
  let db: MemoryPrisma;
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    db = createMemoryPrisma();
    app = createApp(db);
  });

  it('lets a customer create a conversation with an optional initial message', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');

    const response = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({
        subject: 'Billing question',
        initialMessage: {
          body: 'I was charged twice.',
          clientMessageId: 'msg-1',
        },
      });

    expect(response.status).toBe(201);
    const body = CreateConversationResponseSchema.parse(response.body);
    expect(body.conversation.subject).toBe('Billing question');
    expect(body.conversation.customerId).toBe(customer.userId);
    expect(body.message?.clientMessageId).toBe('msg-1');
  });

  it('returns 400 for invalid conversation payloads', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');

    const response = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ subject: '' });

    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('lists only the customer’s conversations and all conversations for agents', async () => {
    const customerA = await registerCustomer(app, 'a@example.com');
    const customerB = await registerCustomer(app, 'b@example.com');
    const agent = await createAgentAndLogin(app, db);

    await createConversation(app, customerA.token, 'A thread');
    await createConversation(app, customerB.token, 'B thread');

    const customerList = await request(app)
      .get('/api/conversations')
      .set('Authorization', `Bearer ${customerA.token}`);
    const agentList = await request(app)
      .get('/api/conversations')
      .set('Authorization', `Bearer ${agent.token}`);

    expect(customerList.status).toBe(200);
    expect(
      ConversationListResponseSchema.parse(customerList.body).conversations,
    ).toHaveLength(1);
    expect(agentList.status).toBe(200);
    expect(
      ConversationListResponseSchema.parse(agentList.body).conversations,
    ).toHaveLength(2);
  });

  it('filters conversations by status and paginates with a cursor', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);

    const first = await createConversation(app, customer.token, 'First');
    const second = await createConversation(app, customer.token, 'Second');
    const third = await createConversation(app, customer.token, 'Third');

    await request(app)
      .patch(`/api/conversations/${third.id}/status`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ status: 'RESOLVED' });

    const openPage = await request(app)
      .get('/api/conversations')
      .query({ status: 'OPEN', limit: 1 })
      .set('Authorization', `Bearer ${customer.token}`);

    const openBody = ConversationListResponseSchema.parse(openPage.body);
    expect(openBody.conversations).toHaveLength(1);
    expect(openBody.conversations[0]?.status).toBe('OPEN');
    expect(openBody.nextCursor).toBeTruthy();

    const nextPage = await request(app)
      .get('/api/conversations')
      .query({ status: 'OPEN', limit: 1, cursor: openBody.nextCursor })
      .set('Authorization', `Bearer ${customer.token}`);

    const nextBody = ConversationListResponseSchema.parse(nextPage.body);
    expect(nextBody.conversations).toHaveLength(1);
    expect(nextBody.conversations[0]?.id).not.toBe(openBody.conversations[0]?.id);
    expect(nextBody.conversations[0]?.status).toBe('OPEN');
    expect(
      [openBody.conversations[0]?.id, nextBody.conversations[0]?.id].sort(),
    ).toEqual([first.id, second.id].sort());
    expect(nextBody.conversations[0]?.id).not.toBe(third.id);
  });

  it('returns conversation details with cursor-paginated messages', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const created = await createConversation(app, customer.token, 'Need help', {
      body: 'First message',
      clientMessageId: 'c-1',
    });

    await request(app)
      .post(`/api/conversations/${created.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Second message', clientMessageId: 'c-2' });

    const firstPage = await request(app)
      .get(`/api/conversations/${created.id}`)
      .query({ limit: 1 })
      .set('Authorization', `Bearer ${customer.token}`);

    const firstBody = ConversationDetailResponseSchema.parse(firstPage.body);
    expect(firstBody.messages).toHaveLength(1);
    expect(firstBody.messages[0]?.clientMessageId).toBe('c-1');
    expect(firstBody.nextCursor).toBeTruthy();

    const secondPage = await request(app)
      .get(`/api/conversations/${created.id}`)
      .query({ limit: 1, cursor: firstBody.nextCursor })
      .set('Authorization', `Bearer ${customer.token}`);

    const secondBody = ConversationDetailResponseSchema.parse(secondPage.body);
    expect(secondBody.messages[0]?.clientMessageId).toBe('c-2');
  });

  it('returns messages created after the after query message id', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const created = await createConversation(app, customer.token, 'Need help', {
      body: 'First message',
      clientMessageId: 'after-1',
    });

    await request(app)
      .post(`/api/conversations/${created.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Second message', clientMessageId: 'after-2' });
    await request(app)
      .post(`/api/conversations/${created.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Third message', clientMessageId: 'after-3' });

    const firstId = db.__messages[0]?.id;
    const response = await request(app)
      .get(`/api/conversations/${created.id}`)
      .query({ after: firstId })
      .set('Authorization', `Bearer ${customer.token}`);

    expect(response.status).toBe(200);
    const body = ConversationDetailResponseSchema.parse(response.body);
    expect(body.messages.map((message) => message.clientMessageId)).toEqual([
      'after-2',
      'after-3',
    ]);
    expect(body.nextCursor).toBeNull();
  });

  it('returns 403 when a customer opens another customer’s conversation', async () => {
    const owner = await registerCustomer(app, 'owner@example.com');
    const other = await registerCustomer(app, 'other@example.com');
    const conversation = await createConversation(app, owner.token, 'Private');

    const response = await request(app)
      .get(`/api/conversations/${conversation.id}`)
      .set('Authorization', `Bearer ${other.token}`);

    expect(response.status).toBe(403);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('FORBIDDEN');
  });

  it('creates a message and returns the existing row for a repeated clientMessageId', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const conversation = await createConversation(app, customer.token, 'Need help');

    const first = await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Hello', clientMessageId: 'retry-1' });

    const retry = await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Hello again', clientMessageId: 'retry-1' });

    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    const original = CreateMessageResponseSchema.parse(first.body);
    const repeated = CreateMessageResponseSchema.parse(retry.body);
    expect(repeated.message.id).toBe(original.message.id);
    expect(repeated.message.body).toBe('Hello');
    expect(db.__messages).toHaveLength(1);
  });

  it('returns 400 for invalid message payloads', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const conversation = await createConversation(app, customer.token, 'Need help');

    const response = await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: '', clientMessageId: '' });

    expect(response.status).toBe(400);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('returns 403 when a customer posts to another customer’s conversation', async () => {
    const owner = await registerCustomer(app, 'owner@example.com');
    const other = await registerCustomer(app, 'other@example.com');
    const conversation = await createConversation(app, owner.token, 'Private');

    const response = await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${other.token}`)
      .send({ body: 'Nope', clientMessageId: 'x-1' });

    expect(response.status).toBe(403);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('FORBIDDEN');
  });

  it('returns 403 when a customer updates conversation status', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const conversation = await createConversation(app, customer.token, 'Need help');

    const response = await request(app)
      .patch(`/api/conversations/${conversation.id}/status`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ status: 'RESOLVED' });

    expect(response.status).toBe(403);
    expect(ApiErrorSchema.parse(response.body).error.code).toBe('FORBIDDEN');
  });

  it('stores messages from different senders that reuse the same clientMessageId', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);
    const conversation = await createConversation(app, customer.token, 'Need help');

    const customerMessage = await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Customer copy', clientMessageId: 'shared-id' });
    const agentMessage = await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ body: 'Agent copy', clientMessageId: 'shared-id' });
    const customerRetry = await request(app)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Customer retry', clientMessageId: 'shared-id' });

    expect(customerMessage.status).toBe(201);
    expect(agentMessage.status).toBe(201);
    expect(customerRetry.status).toBe(200);
    expect(agentMessage.body.message.id).not.toBe(customerMessage.body.message.id);
    expect(customerRetry.body.message.id).toBe(customerMessage.body.message.id);
    expect(customerRetry.body.message.body).toBe('Customer copy');
    expect(db.__messages).toHaveLength(2);
  });

  it('rejects missing, whitespace, and foreign pagination cursors', async () => {
    const owner = await registerCustomer(app, 'owner@example.com');
    const other = await registerCustomer(app, 'other@example.com');
    const owned = await createConversation(app, owner.token, 'Owned', {
      body: 'Hello',
      clientMessageId: 'owned-1',
    });
    const foreign = await createConversation(app, other.token, 'Foreign', {
      body: 'Secret',
      clientMessageId: 'foreign-1',
    });

    const whitespace = await request(app)
      .get('/api/conversations')
      .query({ cursor: '   ' })
      .set('Authorization', `Bearer ${owner.token}`);
    expect(whitespace.status).toBe(400);
    expect(ApiErrorSchema.parse(whitespace.body).error.code).toBe('VALIDATION_ERROR');

    const missing = await request(app)
      .get('/api/conversations')
      .query({ cursor: 'missing-cursor' })
      .set('Authorization', `Bearer ${owner.token}`);
    expect(missing.status).toBe(400);
    expect(ApiErrorSchema.parse(missing.body).error.message).toBe(
      'Invalid pagination cursor',
    );

    const foreignConversation = await request(app)
      .get('/api/conversations')
      .query({ cursor: foreign.id })
      .set('Authorization', `Bearer ${owner.token}`);
    expect(foreignConversation.status).toBe(400);
    expect(ApiErrorSchema.parse(foreignConversation.body).error.message).toBe(
      'Invalid pagination cursor',
    );

    const foreignMessage = await request(app)
      .get(`/api/conversations/${owned.id}`)
      .query({
        cursor: db.__messages.find((row) => row.conversationId === foreign.id)?.id,
      })
      .set('Authorization', `Bearer ${owner.token}`);
    expect(foreignMessage.status).toBe(400);
    expect(ApiErrorSchema.parse(foreignMessage.body).error.message).toBe(
      'Invalid pagination cursor',
    );
  });

  it('does not skip the next OPEN conversation after the page-1 cursor is resolved', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);

    const first = await createConversation(app, customer.token, 'First');
    const second = await createConversation(app, customer.token, 'Second');
    const third = await createConversation(app, customer.token, 'Third');

    const openPage = await request(app)
      .get('/api/conversations')
      .query({ status: 'OPEN', limit: 1 })
      .set('Authorization', `Bearer ${customer.token}`);
    const openBody = ConversationListResponseSchema.parse(openPage.body);
    expect(openBody.conversations[0]?.id).toBe(third.id);
    expect(openBody.nextCursor).toBe(third.id);

    await request(app)
      .patch(`/api/conversations/${third.id}/status`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ status: 'RESOLVED' });

    const nextPage = await request(app)
      .get('/api/conversations')
      .query({ status: 'OPEN', limit: 1, cursor: openBody.nextCursor })
      .set('Authorization', `Bearer ${customer.token}`);
    const nextBody = ConversationListResponseSchema.parse(nextPage.body);
    expect(nextBody.conversations).toHaveLength(1);
    expect(nextBody.conversations[0]?.id).toBe(second.id);
    expect(nextBody.conversations[0]?.id).not.toBe(first.id);
  });

  it('rejects NUL bytes in conversation subjects and message bodies', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');

    const conversation = await request(app)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ subject: 'Need\u0000help' });
    expect(conversation.status).toBe(400);
    expect(ApiErrorSchema.parse(conversation.body).error.code).toBe('VALIDATION_ERROR');

    const created = await createConversation(app, customer.token, 'Need help');
    const message = await request(app)
      .post(`/api/conversations/${created.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Hello\u0000world', clientMessageId: 'nul-1' });
    expect(message.status).toBe(400);
    expect(ApiErrorSchema.parse(message.body).error.code).toBe('VALIDATION_ERROR');
  });

  it('lets an agent update conversation status', async () => {
    const customer = await registerCustomer(app, 'casey@example.com');
    const agent = await createAgentAndLogin(app, db);
    const conversation = await createConversation(app, customer.token, 'Need help');

    const response = await request(app)
      .patch(`/api/conversations/${conversation.id}/status`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ status: 'RESOLVED' });

    expect(response.status).toBe(200);
    expect(response.body.conversation.status).toBe('RESOLVED');
  });
});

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

async function createConversation(
  app: ReturnType<typeof createApp>,
  token: string,
  subject: string,
  initialMessage?: { body: string; clientMessageId: string },
): Promise<{ id: string }> {
  const response = await request(app)
    .post('/api/conversations')
    .set('Authorization', `Bearer ${token}`)
    .send({
      subject,
      ...(initialMessage ? { initialMessage } : {}),
    });

  return { id: response.body.conversation.id as string };
}
