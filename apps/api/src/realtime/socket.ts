import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import {
  ConversationJoinPayloadSchema,
  ConversationLeavePayloadSchema,
  ConversationSyncPayloadSchema,
  MessageSendPayloadSchema,
  MessagesReadPayloadSchema,
  TypingPayloadSchema,
  type ClientToServerEvents,
  type ConversationJoinAck,
  type ConversationLeaveAck,
  type ConversationSyncAck,
  type MessageSendAck,
  type MessagesReadAck,
  type ServerToClientEvents,
  type SocketError,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { verifyAuthToken } from '../lib/auth.js';
import {
  AGENTS_ROOM,
  canAccessAgentsRoom,
  conversationRoom,
  loadConversationForUser,
  type AuthedUser,
} from '../lib/conversations.js';
import { AppError, isAppError } from '../lib/errors.js';
import {
  listMessagesAfter,
  markMessagesRead,
  persistConversationMessage,
} from '../lib/messages.js';
import { parseWithSchema } from '../lib/validate.js';
import {
  emitMessageNew,
  emitReadReceipt,
  type InboxServer,
  type InboxSocketData,
} from './emit.js';
import {
  consumeRateLimit,
  createMemoryRateLimiter,
  DEFAULT_MESSAGE_RATE_LIMIT,
  rateLimitKey,
  rateLimitedSocketError,
  type MemoryRateLimiter,
} from '../middleware/rateLimit.js';

type InboxSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  InboxSocketData
>;

export function safeAck<T>(ack: unknown, payload: T): void {
  if (typeof ack === 'function') {
    (ack as (response: T) => void)(payload);
  }
}

export function attachSocketServer(
  io: InboxServer,
  db: PrismaClient,
  messageLimiter: MemoryRateLimiter = createMemoryRateLimiter(DEFAULT_MESSAGE_RATE_LIMIT),
): void {
  io.use(async (socket, next) => {
    try {
      const token = extractSocketToken(socket);
      if (!token) {
        next(new Error('Authentication required'));
        return;
      }

      const payload = verifyAuthToken(token);
      const user = await db.user.findUnique({ where: { id: payload.sub } });
      if (!user) {
        next(new Error('Authentication required'));
        return;
      }

      socket.data.user = user;
      socket.data.token = token;
      socket.data.typingConversations = new Set();
      next();
    } catch {
      next(new Error('Authentication required'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    socket.data.typingConversations ??= new Set();
    if (canAccessAgentsRoom(user.role)) {
      void socket.join(AGENTS_ROOM);
    }

    socket.on('conversation:join', (payload, ack) => {
      void handleJoin(db, socket, payload, ack);
    });

    socket.on('conversation:leave', (payload, ack) => {
      void handleLeave(db, socket, payload, ack);
    });

    socket.on('message:send', (payload, ack) => {
      void handleMessageSend(io, db, socket, payload, ack, messageLimiter);
    });

    socket.on('typing:start', (payload) => {
      void handleTyping(db, socket, 'typing:start', payload);
    });

    socket.on('typing:stop', (payload) => {
      void handleTyping(db, socket, 'typing:stop', payload);
    });

    socket.on('messages:read', (payload, ack) => {
      void handleMessagesRead(io, db, socket, payload, ack);
    });

    socket.on('conversation:sync', (payload, ack) => {
      void handleConversationSync(db, socket, payload, ack);
    });

    socket.on('disconnecting', () => {
      void handleDisconnect(socket);
    });
  });
}

async function handleJoin(
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack?: unknown,
): Promise<void> {
  try {
    await refreshSocketUser(db, socket);
    const input = parseWithSchema(ConversationJoinPayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    await socket.join(conversationRoom(input.conversationId));
    safeAck<ConversationJoinAck>(ack, { ok: true });
  } catch (error) {
    safeAck<ConversationJoinAck>(ack, { ok: false, error: toSocketError(error) });
    disconnectIfUnauthorized(socket, error);
  }
}

async function handleLeave(
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack?: unknown,
): Promise<void> {
  try {
    await refreshSocketUser(db, socket);
    const input = parseWithSchema(ConversationLeavePayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    await stopTypingInConversation(socket, input.conversationId);
    await socket.leave(conversationRoom(input.conversationId));
    safeAck<ConversationLeaveAck>(ack, { ok: true });
  } catch (error) {
    safeAck<ConversationLeaveAck>(ack, { ok: false, error: toSocketError(error) });
    disconnectIfUnauthorized(socket, error);
  }
}

async function handleMessageSend(
  io: InboxServer,
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack: unknown,
  messageLimiter: MemoryRateLimiter,
): Promise<void> {
  try {
    await refreshSocketUser(db, socket);
    const input = parseWithSchema(MessageSendPayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    const decision = consumeRateLimit(
      messageLimiter,
      rateLimitKey(socket.data.user.id, socket.handshake.address),
    );
    if (!decision.ok) {
      safeAck<MessageSendAck>(ack, { ok: false, error: rateLimitedSocketError() });
      return;
    }
    const result = await persistConversationMessage(
      db,
      socket.data.user,
      input.conversationId,
      {
        body: input.body,
        clientMessageId: input.clientMessageId,
      },
      io,
    );

    if (result.created) {
      emitMessageNew(io, result.message, result.senderRole);
    }

    safeAck<MessageSendAck>(ack, { ok: true, message: result.message });
  } catch (error) {
    safeAck<MessageSendAck>(ack, { ok: false, error: toSocketError(error) });
    disconnectIfUnauthorized(socket, error);
  }
}

async function handleTyping(
  db: PrismaClient,
  socket: InboxSocket,
  event: 'typing:start' | 'typing:stop',
  payload: unknown,
): Promise<void> {
  try {
    await refreshSocketUser(db, socket);
    const input = parseWithSchema(TypingPayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    if (event === 'typing:start') {
      socket.data.typingConversations.add(input.conversationId);
    } else {
      socket.data.typingConversations.delete(input.conversationId);
    }
    socket.to(conversationRoom(input.conversationId)).emit(event, {
      conversationId: input.conversationId,
      userId: socket.data.user.id,
      name: socket.data.user.name,
    });
  } catch (error) {
    disconnectIfUnauthorized(socket, error);
    // Typing is fire-and-forget; unauthorized events are dropped.
  }
}

async function handleMessagesRead(
  io: InboxServer,
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack?: unknown,
): Promise<void> {
  try {
    await refreshSocketUser(db, socket);
    const input = parseWithSchema(MessagesReadPayloadSchema, payload);
    const receipt = await markMessagesRead(
      db,
      socket.data.user,
      input.conversationId,
      input.upToMessageId,
    );
    emitReadReceipt(io, receipt);
    safeAck<MessagesReadAck>(ack, { ok: true, receipt });
  } catch (error) {
    safeAck<MessagesReadAck>(ack, { ok: false, error: toSocketError(error) });
    disconnectIfUnauthorized(socket, error);
  }
}

async function handleConversationSync(
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack?: unknown,
): Promise<void> {
  try {
    await refreshSocketUser(db, socket);
    const input = parseWithSchema(ConversationSyncPayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    const messages = await listMessagesAfter(
      db,
      input.conversationId,
      input.lastSeenMessageId,
    );
    safeAck<ConversationSyncAck>(ack, { ok: true, messages });
  } catch (error) {
    safeAck<ConversationSyncAck>(ack, { ok: false, error: toSocketError(error) });
    disconnectIfUnauthorized(socket, error);
  }
}

async function handleDisconnect(socket: InboxSocket): Promise<void> {
  await stopAllTyping(socket);
}

async function refreshSocketUser(
  db: PrismaClient,
  socket: InboxSocket,
): Promise<AuthedUser> {
  try {
    const payload = verifyAuthToken(socket.data.token);
    const user = await db.user.findUnique({ where: { id: payload.sub } });
    if (!user) {
      throw unauthorizedError();
    }

    const previousRole = socket.data.user.role;
    socket.data.user = user;

    if (canAccessAgentsRoom(previousRole) && !canAccessAgentsRoom(user.role)) {
      await socket.leave(AGENTS_ROOM);
      await leaveUnauthorizedConversationRooms(db, socket, user);
    } else if (!canAccessAgentsRoom(previousRole) && canAccessAgentsRoom(user.role)) {
      await socket.join(AGENTS_ROOM);
    }

    return user;
  } catch (error) {
    if (isAppError(error) && error.status === 401) {
      throw error;
    }
    throw unauthorizedError();
  }
}

async function leaveUnauthorizedConversationRooms(
  db: PrismaClient,
  socket: InboxSocket,
  user: AuthedUser,
): Promise<void> {
  for (const room of socket.rooms) {
    if (!room.startsWith('conv:')) {
      continue;
    }
    const conversationId = room.slice('conv:'.length);
    const conversation = await db.conversation.findUnique({
      where: { id: conversationId },
    });
    if (!conversation || conversation.customerId !== user.id) {
      await stopTypingInConversation(socket, conversationId);
      await socket.leave(room);
    }
  }
}

async function stopTypingInConversation(
  socket: InboxSocket,
  conversationId: string,
): Promise<void> {
  if (!socket.data.typingConversations.has(conversationId)) {
    return;
  }
  socket.data.typingConversations.delete(conversationId);
  emitTypingStop(socket, conversationId);
}

async function stopAllTyping(socket: InboxSocket): Promise<void> {
  const conversationIds = [...socket.data.typingConversations];
  socket.data.typingConversations.clear();
  for (const conversationId of conversationIds) {
    emitTypingStop(socket, conversationId);
  }
}

function emitTypingStop(socket: InboxSocket, conversationId: string): void {
  socket.to(conversationRoom(conversationId)).emit('typing:stop', {
    conversationId,
    userId: socket.data.user.id,
    name: socket.data.user.name,
  });
}

function disconnectIfUnauthorized(socket: InboxSocket, error: unknown): void {
  if (isAppError(error) && error.status === 401) {
    socket.disconnect(true);
  }
}

function unauthorizedError(): AppError {
  return new AppError(401, 'UNAUTHORIZED', 'Authentication required');
}

function extractSocketToken(socket: Socket): string | null {
  const authToken = socket.handshake.auth?.token;
  if (typeof authToken === 'string' && authToken.trim()) {
    return stripBearer(authToken.trim());
  }

  const header = socket.handshake.headers.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    return token || null;
  }

  return null;
}

function stripBearer(token: string): string {
  return token.startsWith('Bearer ') ? token.slice('Bearer '.length).trim() : token;
}

function toSocketError(error: unknown): SocketError {
  if (isAppError(error)) {
    return { code: error.code, message: error.message };
  }
  return { code: 'INTERNAL_ERROR', message: 'Internal server error' };
}

export function createInboxServer(
  httpServer: HttpServer,
  corsOrigin: string | string[],
): InboxServer {
  return new Server(httpServer, {
    cors: { origin: corsOrigin },
  });
}
