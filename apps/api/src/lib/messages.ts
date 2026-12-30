import {
  CreateMessageRequestSchema,
  type CreateMessageRequest,
  type Message,
} from '@resolveai/shared';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { InboxServer } from '../realtime/emit.js';
import {
  loadConversationForUser,
  withLockedConversation,
  type AuthedUser,
} from './conversations.js';
import { AppError } from './errors.js';
import { serializeMessage } from './serialize.js';
import { markPendingDraftsStale } from './staleDrafts.js';
import { parseWithSchema } from './validate.js';

type MessageRecord = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  clientMessageId: string;
  readAt: Date | null;
  createdAt: Date;
};

export type CreatedMessageResult = {
  message: Message;
  created: boolean;
  senderRole: AuthedUser['role'];
};

export async function createConversationMessage(
  db: PrismaClient,
  user: AuthedUser,
  conversationId: string,
  rawInput: unknown,
  io?: InboxServer,
): Promise<CreatedMessageResult> {
  const input = parseWithSchema(CreateMessageRequestSchema, rawInput);
  const conversation = await loadConversationForUser(db, conversationId, user);
  return persistConversationMessage(db, user, conversation.id, input, io);
}

export async function persistConversationMessage(
  db: PrismaClient,
  user: AuthedUser,
  conversationId: string,
  input: CreateMessageRequest,
  io?: InboxServer,
): Promise<CreatedMessageResult> {
  const existing = await db.message.findUnique({
    where: {
      conversationId_senderId_clientMessageId: {
        conversationId,
        senderId: user.id,
        clientMessageId: input.clientMessageId,
      },
    },
  });

  if (existing) {
    return {
      message: serializeMessage(existing),
      created: false,
      senderRole: user.role,
    };
  }

  try {
    const createdMessage = await withLockedConversation(
      db,
      conversationId,
      async (tx) => {
        const conversation = await tx.conversation.findUnique({
          where: { id: conversationId },
        });
        if (!conversation) {
          throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
        }
        if (user.role === 'CUSTOMER' && conversation.status === 'RESOLVED') {
          throw new AppError(
            409,
            'CONFLICT',
            'This conversation is resolved and cannot accept new customer messages',
          );
        }

        const message = await tx.message.create({
          data: {
            conversationId,
            senderId: user.id,
            body: input.body,
            clientMessageId: input.clientMessageId,
          },
        });

        await tx.conversation.update({
          where: { id: conversationId },
          data: { updatedAt: new Date() },
        });

        if (user.role === 'CUSTOMER') {
          await markPendingDraftsStale(tx, conversationId, io);
        }

        return message;
      },
    );

    return {
      message: serializeMessage(createdMessage),
      created: true,
      senderRole: user.role,
    };
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const raced = await db.message.findUnique({
        where: {
          conversationId_senderId_clientMessageId: {
            conversationId,
            senderId: user.id,
            clientMessageId: input.clientMessageId,
          },
        },
      });
      if (raced) {
        return {
          message: serializeMessage(raced),
          created: false,
          senderRole: user.role,
        };
      }
    }
    throw error;
  }
}

export async function listMessagesAfter(
  db: PrismaClient,
  conversationId: string,
  lastSeenMessageId: string,
): Promise<Message[]> {
  const lastSeen = await db.message.findUnique({
    where: { id: lastSeenMessageId },
  });

  if (!lastSeen || lastSeen.conversationId !== conversationId) {
    throw new AppError(404, 'NOT_FOUND', 'Message not found');
  }

  const rows = (await db.message.findMany({
    where: { conversationId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })) as MessageRecord[];

  const lastSeenIndex = rows.findIndex((row) => row.id === lastSeen.id);
  if (lastSeenIndex === -1) {
    throw new AppError(404, 'NOT_FOUND', 'Message not found');
  }

  return rows.slice(lastSeenIndex + 1).map(serializeMessage);
}

export async function markMessagesRead(
  db: PrismaClient,
  user: AuthedUser,
  conversationId: string,
  upToMessageId: string,
): Promise<{
  conversationId: string;
  readerId: string;
  upToMessageId: string;
  readAt: string;
  messageIds: string[];
}> {
  await loadConversationForUser(db, conversationId, user);

  const upTo = await db.message.findUnique({
    where: { id: upToMessageId },
  });
  if (!upTo || upTo.conversationId !== conversationId) {
    throw new AppError(404, 'NOT_FOUND', 'Message not found');
  }

  const rows = (await db.message.findMany({
    where: { conversationId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  })) as MessageRecord[];

  const upToIndex = rows.findIndex((row) => row.id === upTo.id);
  if (upToIndex === -1) {
    throw new AppError(404, 'NOT_FOUND', 'Message not found');
  }

  const unread = rows
    .slice(0, upToIndex + 1)
    .filter((row) => row.senderId !== user.id && row.readAt === null);

  const readAt = new Date();
  if (unread.length > 0) {
    await db.message.updateMany({
      where: {
        id: { in: unread.map((row) => row.id) },
        conversationId,
        readAt: null,
      },
      data: { readAt },
    });
  }

  return {
    conversationId,
    readerId: user.id,
    upToMessageId,
    readAt: readAt.toISOString(),
    messageIds: unread.map((row) => row.id),
  };
}

export function isUniqueConstraintError(error: unknown): boolean {
  return hasPrismaCode(error, 'P2002');
}

export function hasPrismaCode(error: unknown, code: string): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === code;
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === code
  );
}
