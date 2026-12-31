import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { io as ioClient, type Socket } from 'socket.io-client';
import {
  ConversationSyncAckSchema,
  MessageNewEventSchema,
  MessageSendAckSchema,
  MessagesReadReceiptSchema,
  TypingEventSchema,
  type ClientToServerEvents,
  type Message,
  type ServerToClientEvents,
} from '@resolveai/shared';
import { hashPassword } from '../lib/auth.js';
import { createRealtimeServer, type RealtimeServer } from '../server.js';
import { createMemoryPrisma, type MemoryPrisma } from '../test/memoryPrisma.js';

type TestSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

describe('Socket.IO inbox', () => {
  let db: MemoryPrisma;
  let realtime: RealtimeServer;
  let url: string;
  const sockets: TestSocket[] = [];

  beforeEach(async () => {
    db = createMemoryPrisma();
    realtime = createRealtimeServer(db);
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

  it('rejects an unauthenticated socket connection', async () => {
    const socket = track(ioClient(url, { transports: ['websocket'], forceNew: true }));
    const error = await waitForConnectError(socket);
    expect(error.message).toMatch(/Authentication required/i);
    expect(socket.connected).toBe(false);
  });

  it('blocks a customer from joining another customer’s conversation room', async () => {
    const owner = await registerCustomer('owner@example.com');
    const other = await registerCustomer('other@example.com');
    const conversation = await createConversation(owner.token, 'Private');

    const otherSocket = await connectAuthed(other.token);
    const ack = await emitAck(otherSocket, 'conversation:join', {
      conversationId: conversation.id,
    });

    expect(ack).toEqual({
      ok: false,
      error: {
        code: 'FORBIDDEN',
        message: 'You do not have access to this conversation',
      },
    });

    const received: Message[] = [];
    otherSocket.on('message:new', (payload) => {
      received.push(MessageNewEventSchema.parse(payload).message);
    });

    const ownerSocket = await connectAuthed(owner.token);
    await emitAck(ownerSocket, 'conversation:join', {
      conversationId: conversation.id,
    });
    const sendAck = MessageSendAckSchema.parse(
      await emitAck(ownerSocket, 'message:send', {
        conversationId: conversation.id,
        body: 'Secret',
        clientMessageId: 'secret-1',
      }),
    );
    expect(sendAck.ok).toBe(true);

    await delay(50);
    expect(received).toHaveLength(0);
  });

  it('broadcasts message:new between a customer and an agent', async () => {
    const customer = await registerCustomer('casey@example.com');
    const agent = await createAgentAndLogin();
    const conversation = await createConversation(customer.token, 'Need help');

    const customerSocket = await connectAuthed(customer.token);
    const agentSocket = await connectAuthed(agent.token);
    await emitAck(customerSocket, 'conversation:join', {
      conversationId: conversation.id,
    });
    await emitAck(agentSocket, 'conversation:join', {
      conversationId: conversation.id,
    });

    const agentReceived = waitForEvent(agentSocket, 'message:new');
    const customerAck = MessageSendAckSchema.parse(
      await emitAck(customerSocket, 'message:send', {
        conversationId: conversation.id,
        body: 'My invoice looks wrong',
        clientMessageId: 'live-1',
      }),
    );
    expect(customerAck.ok).toBe(true);
    if (!customerAck.ok) {
      throw new Error('expected successful send');
    }

    const agentEvent = MessageNewEventSchema.parse(await agentReceived);
    expect(agentEvent.message.id).toBe(customerAck.message.id);
    expect(agentEvent.message.body).toBe('My invoice looks wrong');

    const customerReceived = waitForEvent(customerSocket, 'message:new');
    const agentAck = MessageSendAckSchema.parse(
      await emitAck(agentSocket, 'message:send', {
        conversationId: conversation.id,
        body: 'I can help with that',
        clientMessageId: 'live-2',
      }),
    );
    expect(agentAck.ok).toBe(true);
    if (!agentAck.ok) {
      throw new Error('expected successful send');
    }

    const customerEvent = MessageNewEventSchema.parse(await customerReceived);
    expect(customerEvent.message.id).toBe(agentAck.message.id);
    expect(customerEvent.message.body).toBe('I can help with that');
  });

  it('broadcasts conversation:updated when an agent resolves a thread', async () => {
    const customer = await registerCustomer('casey@example.com');
    const agent = await createAgentAndLogin();
    const conversation = await createConversation(customer.token, 'Need help');
    const customerSocket = await connectAuthed(customer.token);
    const agentSocket = await connectAuthed(agent.token);
    await emitAck(customerSocket, 'conversation:join', {
      conversationId: conversation.id,
    });

    const customerUpdated = waitForEvent(customerSocket, 'conversation:updated');
    const agentUpdated = waitForEvent(agentSocket, 'conversation:updated');
    const resolved = await request(realtime.app)
      .patch(`/api/conversations/${conversation.id}/status`)
      .set('Authorization', `Bearer ${agent.token}`)
      .send({ status: 'RESOLVED' });
    expect(resolved.status).toBe(200);

    const customerEvent = await customerUpdated;
    const agentEvent = await agentUpdated;
    expect(customerEvent.conversation.status).toBe('RESOLVED');
    expect(agentEvent.conversation.id).toBe(conversation.id);
  });

  it('returns the existing message when message:send repeats a clientMessageId', async () => {
    const customer = await registerCustomer('casey@example.com');
    const conversation = await createConversation(customer.token, 'Need help');
    const socket = await connectAuthed(customer.token);
    await emitAck(socket, 'conversation:join', { conversationId: conversation.id });

    const first = MessageSendAckSchema.parse(
      await emitAck(socket, 'message:send', {
        conversationId: conversation.id,
        body: 'Hello',
        clientMessageId: 'retry-socket-1',
      }),
    );
    const retry = MessageSendAckSchema.parse(
      await emitAck(socket, 'message:send', {
        conversationId: conversation.id,
        body: 'Hello again',
        clientMessageId: 'retry-socket-1',
      }),
    );

    expect(first.ok).toBe(true);
    expect(retry.ok).toBe(true);
    if (!first.ok || !retry.ok) {
      throw new Error('expected successful sends');
    }
    expect(retry.message.id).toBe(first.message.id);
    expect(retry.message.body).toBe('Hello');
    expect(db.__messages).toHaveLength(1);
  });

  it('broadcasts typing:start, typing:stop, and messages:read_receipt', async () => {
    const customer = await registerCustomer('casey@example.com');
    const agent = await createAgentAndLogin();
    const conversation = await createConversation(customer.token, 'Need help', {
      body: 'Please look at this',
      clientMessageId: 'read-1',
    });
    const firstMessageId = db.__messages[0]?.id;
    expect(firstMessageId).toBeTruthy();

    const customerSocket = await connectAuthed(customer.token);
    const agentSocket = await connectAuthed(agent.token);
    await emitAck(customerSocket, 'conversation:join', {
      conversationId: conversation.id,
    });
    await emitAck(agentSocket, 'conversation:join', {
      conversationId: conversation.id,
    });

    const typingStart = waitForEvent(agentSocket, 'typing:start');
    customerSocket.emit('typing:start', { conversationId: conversation.id });
    expect(TypingEventSchema.parse(await typingStart)).toMatchObject({
      conversationId: conversation.id,
      userId: customer.userId,
    });

    const typingStop = waitForEvent(agentSocket, 'typing:stop');
    customerSocket.emit('typing:stop', { conversationId: conversation.id });
    expect(TypingEventSchema.parse(await typingStop)).toMatchObject({
      conversationId: conversation.id,
      userId: customer.userId,
    });

    const receiptEvent = waitForEvent(customerSocket, 'messages:read_receipt');
    const readAck = await emitAck(agentSocket, 'messages:read', {
      conversationId: conversation.id,
      upToMessageId: firstMessageId,
    });
    expect(readAck).toMatchObject({ ok: true });

    const receipt = MessagesReadReceiptSchema.parse(await receiptEvent);
    expect(receipt.conversationId).toBe(conversation.id);
    expect(receipt.readerId).toBe(agent.userId);
    expect(receipt.upToMessageId).toBe(firstMessageId);
    expect(receipt.messageIds).toEqual([firstMessageId]);
    expect(db.__messages[0]?.readAt).toBeTruthy();
  });

  it('returns missed messages after lastSeenMessageId on conversation:sync', async () => {
    const customer = await registerCustomer('casey@example.com');
    const conversation = await createConversation(customer.token, 'Need help', {
      body: 'First',
      clientMessageId: 'sync-1',
    });

    await request(realtime.httpServer)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Second', clientMessageId: 'sync-2' });
    await request(realtime.httpServer)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Third', clientMessageId: 'sync-3' });

    const firstId = db.__messages[0]?.id;
    expect(firstId).toBeTruthy();

    const socket = await connectAuthed(customer.token);
    await emitAck(socket, 'conversation:join', { conversationId: conversation.id });
    const ack = ConversationSyncAckSchema.parse(
      await emitAck(socket, 'conversation:sync', {
        conversationId: conversation.id,
        lastSeenMessageId: firstId,
      }),
    );

    expect(ack.ok).toBe(true);
    if (!ack.ok) {
      throw new Error('expected successful sync');
    }
    expect(ack.messages.map((message) => message.clientMessageId)).toEqual([
      'sync-2',
      'sync-3',
    ]);

    const rest = await request(realtime.httpServer)
      .get(`/api/conversations/${conversation.id}`)
      .query({ after: firstId })
      .set('Authorization', `Bearer ${customer.token}`);
    expect(rest.status).toBe(200);
    expect(
      rest.body.messages.map((message: Message) => message.clientMessageId),
    ).toEqual(['sync-2', 'sync-3']);
  });

  it('does not crash when a Socket.IO ack is not a function', async () => {
    const customer = await registerCustomer('casey@example.com');
    const conversation = await createConversation(customer.token, 'Need help', {
      body: 'First',
      clientMessageId: 'ack-1',
    });
    await connectAuthed(customer.token);
    const serverSocket = [...realtime.io.sockets.sockets.values()][0];
    expect(serverSocket).toBeTruthy();

    const rejections: unknown[] = [];
    const onRejection = (reason: unknown) => {
      rejections.push(reason);
    };
    process.on('unhandledRejection', onRejection);

    try {
      const firstMessageId = db.__messages[0]?.id;
      invokeHandler(
        serverSocket,
        'conversation:join',
        {
          conversationId: conversation.id,
        },
        'not-a-function',
      );
      invokeHandler(
        serverSocket,
        'message:send',
        {
          conversationId: conversation.id,
          body: 'Still works',
          clientMessageId: 'ack-2',
        },
        { bad: true },
      );
      invokeHandler(
        serverSocket,
        'messages:read',
        {
          conversationId: conversation.id,
          upToMessageId: firstMessageId,
        },
        12,
      );
      invokeHandler(
        serverSocket,
        'conversation:sync',
        {
          conversationId: conversation.id,
          lastSeenMessageId: firstMessageId,
        },
        'nope',
      );
      invokeHandler(
        serverSocket,
        'conversation:leave',
        {
          conversationId: conversation.id,
        },
        true,
      );
      await delay(80);
      expect(rejections).toEqual([]);
      expect(realtime.httpServer.listening).toBe(true);
    } finally {
      process.off('unhandledRejection', onRejection);
    }
  });

  it('re-verifies socket auth on conversation events', async () => {
    const customer = await registerCustomer('owner@example.com');
    const other = await registerCustomer('other@example.com');
    const conversation = await createConversation(other.token, 'Private');
    const socket = await connectAuthed(customer.token);
    const serverSocket = [...realtime.io.sockets.sockets.values()][0];
    expect(serverSocket).toBeTruthy();

    serverSocket!.data.token = jwt.sign(
      {
        sub: customer.userId,
        email: 'owner@example.com',
        role: 'CUSTOMER',
        exp: Math.floor(Date.now() / 1000) - 30,
      },
      process.env.JWT_SECRET ?? 'test-jwt-secret',
    );

    const expiredAck = await emitAck(socket, 'conversation:join', {
      conversationId: conversation.id,
    });
    expect(expiredAck).toMatchObject({
      ok: false,
      error: { code: 'UNAUTHORIZED' },
    });
    await waitForDisconnect(socket);
  });

  it('disconnects a socket when the authenticated user is deleted', async () => {
    const customer = await registerCustomer('casey@example.com');
    const conversation = await createConversation(customer.token, 'Need help');
    const socket = await connectAuthed(customer.token);

    db.__users.splice(
      db.__users.findIndex((user) => user.id === customer.userId),
      1,
    );

    const ack = await emitAck(socket, 'conversation:join', {
      conversationId: conversation.id,
    });
    expect(ack).toMatchObject({
      ok: false,
      error: { code: 'UNAUTHORIZED' },
    });
    await waitForDisconnect(socket);
  });

  it('enforces current CUSTOMER RBAC after an agent is demoted', async () => {
    const owner = await registerCustomer('owner@example.com');
    const agent = await createAgentAndLogin();
    const conversation = await createConversation(owner.token, 'Private');
    const agentSocket = await connectAuthed(agent.token);

    const allowed = await emitAck(agentSocket, 'conversation:join', {
      conversationId: conversation.id,
    });
    expect(allowed).toEqual({ ok: true });

    const agentUser = db.__users.find((user) => user.id === agent.userId);
    expect(agentUser).toBeTruthy();
    agentUser!.role = 'CUSTOMER';

    const denied = await emitAck(agentSocket, 'conversation:join', {
      conversationId: conversation.id,
    });
    expect(denied).toEqual({
      ok: false,
      error: {
        code: 'FORBIDDEN',
        message: 'You do not have access to this conversation',
      },
    });
    expect(agentSocket.connected).toBe(true);
  });

  it('emits typing:stop when a typing socket disconnects or leaves', async () => {
    const customer = await registerCustomer('casey@example.com');
    const agent = await createAgentAndLogin();
    const conversation = await createConversation(customer.token, 'Need help');

    const customerSocket = await connectAuthed(customer.token);
    const agentSocket = await connectAuthed(agent.token);
    await emitAck(customerSocket, 'conversation:join', {
      conversationId: conversation.id,
    });
    await emitAck(agentSocket, 'conversation:join', {
      conversationId: conversation.id,
    });

    const typingStart = waitForEvent(agentSocket, 'typing:start');
    customerSocket.emit('typing:start', { conversationId: conversation.id });
    await typingStart;

    const disconnectStop = waitForEvent(agentSocket, 'typing:stop');
    customerSocket.disconnect();
    expect(TypingEventSchema.parse(await disconnectStop)).toMatchObject({
      conversationId: conversation.id,
      userId: customer.userId,
    });

    const rejoined = await connectAuthed(customer.token);
    await emitAck(rejoined, 'conversation:join', {
      conversationId: conversation.id,
    });
    const restart = waitForEvent(agentSocket, 'typing:start');
    rejoined.emit('typing:start', { conversationId: conversation.id });
    await restart;

    const leaveStop = waitForEvent(agentSocket, 'typing:stop');
    await emitAck(rejoined, 'conversation:leave', {
      conversationId: conversation.id,
    });
    expect(TypingEventSchema.parse(await leaveStop)).toMatchObject({
      conversationId: conversation.id,
      userId: customer.userId,
    });
  });

  it('rate limits socket message sends and shares the HTTP bucket', async () => {
    await closeRealtime(realtime);
    realtime = createRealtimeServer(db, undefined, {
      message: { limit: 1, windowMs: 60_000 },
    });
    const port = await listen(realtime);
    url = `http://127.0.0.1:${port}`;

    const customer = await registerCustomer('limit@example.com');
    const conversation = await createConversation(customer.token, 'Limit');
    const socket = await connectAuthed(customer.token);
    await emitAck(socket, 'conversation:join', {
      conversationId: conversation.id,
    });

    const first = MessageSendAckSchema.parse(
      await emitAck(socket, 'message:send', {
        conversationId: conversation.id,
        body: 'First',
        clientMessageId: 'limit-1',
      }),
    );
    const second = MessageSendAckSchema.parse(
      await emitAck(socket, 'message:send', {
        conversationId: conversation.id,
        body: 'Second',
        clientMessageId: 'limit-2',
      }),
    );
    const http = await request(realtime.httpServer)
      .post(`/api/conversations/${conversation.id}/messages`)
      .set('Authorization', `Bearer ${customer.token}`)
      .send({ body: 'Third', clientMessageId: 'limit-3' });

    expect(first.ok).toBe(true);
    expect(second).toEqual({
      ok: false,
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests. Please try again later.',
      },
    });
    expect(http.status).toBe(429);
  });

  async function registerCustomer(
    email: string,
  ): Promise<{ token: string; userId: string }> {
    const response = await request(realtime.httpServer)
      .post('/api/auth/register')
      .send({
        email,
        password: 'password123',
        name: 'Customer',
      });
    return {
      token: response.body.token as string,
      userId: response.body.user.id as string,
    };
  }

  async function createAgentAndLogin(): Promise<{ token: string; userId: string }> {
    const agent = await db.user.create({
      data: {
        email: 'agent@example.com',
        name: 'Agent',
        passwordHash: await hashPassword('password123'),
        role: 'AGENT',
      },
    });

    const response = await request(realtime.httpServer).post('/api/auth/login').send({
      email: 'agent@example.com',
      password: 'password123',
    });

    return { token: response.body.token as string, userId: agent.id };
  }

  async function createConversation(
    token: string,
    subject: string,
    initialMessage?: { body: string; clientMessageId: string },
  ): Promise<{ id: string }> {
    const response = await request(realtime.httpServer)
      .post('/api/conversations')
      .set('Authorization', `Bearer ${token}`)
      .send({
        subject,
        ...(initialMessage ? { initialMessage } : {}),
      });

    return { id: response.body.conversation.id as string };
  }

  async function connectAuthed(token: string): Promise<TestSocket> {
    const socket = track(
      ioClient(url, {
        transports: ['websocket'],
        forceNew: true,
        auth: { token },
      }),
    );
    await waitForConnect(socket);
    return socket;
  }

  function track(socket: TestSocket): TestSocket {
    sockets.push(socket);
    return socket;
  }
});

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

function waitForConnect(socket: TestSocket): Promise<void> {
  return new Promise((resolve, reject) => {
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
}

function waitForConnectError(socket: TestSocket): Promise<Error> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Expected connect_error but none arrived')),
      4000,
    );
    socket.on('connect', () => {
      clearTimeout(timer);
      reject(new Error('Unauthenticated socket connected'));
    });
    socket.on('connect_error', (error) => {
      clearTimeout(timer);
      resolve(error);
    });
  });
}

function waitForEvent<Event extends keyof ServerToClientEvents>(
  socket: TestSocket,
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

function emitAck(
  socket: TestSocket,
  event: keyof ClientToServerEvents,
  payload: unknown,
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ${String(event)} ack`)),
      4000,
    );
    const emit = socket.emit.bind(socket) as (
      eventName: string,
      body: unknown,
      ack: (response: unknown) => void,
    ) => void;
    emit(event, payload, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function waitForDisconnect(socket: TestSocket): Promise<void> {
  if (!socket.connected) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Timed out waiting for disconnect')),
      4000,
    );
    socket.once('disconnect', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

function invokeHandler(
  serverSocket: unknown,
  event: string,
  payload: unknown,
  ack: unknown,
): void {
  const listeners = (
    serverSocket as
      | { listeners?: (eventName: string) => Array<(...args: unknown[]) => void> }
      | undefined
  )?.listeners?.(event);
  const listener = listeners?.[0];
  if (!listener) {
    throw new Error(`Missing server listener for ${event}`);
  }
  listener(payload, ack);
}
