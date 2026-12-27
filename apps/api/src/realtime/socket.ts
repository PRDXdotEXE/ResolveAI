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
import { isAppError } from '../lib/errors.js';
import {
  listMessagesAfter,
  markMessagesRead,
  persistConversationMessage,
} from '../lib/messages.js';
import { parseWithSchema } from '../lib/validate.js';
import { emitMessageNew, emitReadReceipt, type InboxServer } from './emit.js';

type InboxSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  { user: AuthedUser }
>;

export function attachSocketServer(io: InboxServer, db: PrismaClient): void {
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
      next();
    } catch {
      next(new Error('Authentication required'));
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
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
      void handleMessageSend(io, db, socket, payload, ack);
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
  });
}

async function handleJoin(
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack?: (response: ConversationJoinAck) => void,
): Promise<void> {
  try {
    const input = parseWithSchema(ConversationJoinPayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    await socket.join(conversationRoom(input.conversationId));
    ack?.({ ok: true });
  } catch (error) {
    ack?.({ ok: false, error: toSocketError(error) });
  }
}

async function handleLeave(
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack?: (response: ConversationLeaveAck) => void,
): Promise<void> {
  try {
    const input = parseWithSchema(ConversationLeavePayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    await socket.leave(conversationRoom(input.conversationId));
    ack?.({ ok: true });
  } catch (error) {
    ack?.({ ok: false, error: toSocketError(error) });
  }
}

async function handleMessageSend(
  io: InboxServer,
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack?: (response: MessageSendAck) => void,
): Promise<void> {
  try {
    const input = parseWithSchema(MessageSendPayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    const result = await persistConversationMessage(
      db,
      socket.data.user,
      input.conversationId,
      {
        body: input.body,
        clientMessageId: input.clientMessageId,
      },
    );

    if (result.created) {
      emitMessageNew(io, result.message, result.senderRole);
    }

    ack?.({ ok: true, message: result.message });
  } catch (error) {
    ack?.({ ok: false, error: toSocketError(error) });
  }
}

async function handleTyping(
  db: PrismaClient,
  socket: InboxSocket,
  event: 'typing:start' | 'typing:stop',
  payload: unknown,
): Promise<void> {
  try {
    const input = parseWithSchema(TypingPayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    socket.to(conversationRoom(input.conversationId)).emit(event, {
      conversationId: input.conversationId,
      userId: socket.data.user.id,
      name: socket.data.user.name,
    });
  } catch {
    // Typing is fire-and-forget; unauthorized events are dropped.
  }
}

async function handleMessagesRead(
  io: InboxServer,
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack?: (response: MessagesReadAck) => void,
): Promise<void> {
  try {
    const input = parseWithSchema(MessagesReadPayloadSchema, payload);
    const receipt = await markMessagesRead(
      db,
      socket.data.user,
      input.conversationId,
      input.upToMessageId,
    );
    emitReadReceipt(io, receipt);
    ack?.({ ok: true, receipt });
  } catch (error) {
    ack?.({ ok: false, error: toSocketError(error) });
  }
}

async function handleConversationSync(
  db: PrismaClient,
  socket: InboxSocket,
  payload: unknown,
  ack?: (response: ConversationSyncAck) => void,
): Promise<void> {
  try {
    const input = parseWithSchema(ConversationSyncPayloadSchema, payload);
    await loadConversationForUser(db, input.conversationId, socket.data.user);
    const messages = await listMessagesAfter(
      db,
      input.conversationId,
      input.lastSeenMessageId,
    );
    ack?.({ ok: true, messages });
  } catch (error) {
    ack?.({ ok: false, error: toSocketError(error) });
  }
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
  corsOrigin: string,
): InboxServer {
  return new Server(httpServer, {
    cors: { origin: corsOrigin },
  });
}
