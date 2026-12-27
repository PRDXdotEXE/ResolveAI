import type { ConversationStatus, Role } from '../generated/prisma/enums.js';
import type { PrismaClient } from '../generated/prisma/client.js';

type UserRecord = {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: Role;
  createdAt: Date;
  updatedAt: Date;
};

type ConversationRecord = {
  id: string;
  customerId: string;
  assignedAgentId: string | null;
  subject: string;
  status: ConversationStatus;
  createdAt: Date;
  updatedAt: Date;
};

type MessageRecord = {
  id: string;
  conversationId: string;
  senderId: string;
  body: string;
  clientMessageId: string;
  readAt: Date | null;
  createdAt: Date;
};

type UniqueConstraintError = Error & { code: 'P2002' };
type NotFoundError = Error & { code: 'P2025' };

export type MemoryPrisma = PrismaClient & {
  __users: UserRecord[];
  __conversations: ConversationRecord[];
  __messages: MessageRecord[];
};

export function createMemoryPrisma(): MemoryPrisma {
  const users: UserRecord[] = [];
  const conversations: ConversationRecord[] = [];
  const messages: MessageRecord[] = [];
  let sequence = 0;
  let clock = Date.now();

  const nextId = (prefix: string): string => {
    sequence += 1;
    return `${prefix}_${sequence.toString().padStart(4, '0')}`;
  };

  const now = (): Date => {
    clock += 1;
    return new Date(clock);
  };

  const db = {
    __users: users,
    __conversations: conversations,
    __messages: messages,
    $queryRaw: async () => [{ extname: 'vector' }],
    user: {
      findUnique: async ({
        where,
      }: {
        where: { id?: string; email?: string };
      }): Promise<UserRecord | null> => {
        if (where.id) {
          return users.find((user) => user.id === where.id) ?? null;
        }
        if (where.email) {
          return users.find((user) => user.email === where.email) ?? null;
        }
        return null;
      },
      create: async ({
        data,
      }: {
        data: {
          email: string;
          name: string;
          passwordHash: string;
          role: Role;
        };
      }): Promise<UserRecord> => {
        if (users.some((user) => user.email === data.email)) {
          throw uniqueError('User.email');
        }
        const timestamp = now();
        const user: UserRecord = {
          id: nextId('user'),
          email: data.email,
          name: data.name,
          passwordHash: data.passwordHash,
          role: data.role,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        users.push(user);
        return user;
      },
    },
    conversation: {
      create: async ({
        data,
        include,
      }: {
        data: {
          customerId: string;
          subject: string;
          status?: ConversationStatus;
          assignedAgentId?: string | null;
          messages?: {
            create: {
              senderId: string;
              body: string;
              clientMessageId: string;
            };
          };
        };
        include?: {
          messages?: { orderBy?: { createdAt: 'asc' | 'desc' }; take?: number };
        };
      }): Promise<ConversationRecord & { messages: MessageRecord[] }> => {
        const timestamp = now();
        const conversation: ConversationRecord = {
          id: nextId('conv'),
          customerId: data.customerId,
          assignedAgentId: data.assignedAgentId ?? null,
          subject: data.subject,
          status: data.status ?? 'OPEN',
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        conversations.push(conversation);

        const createdMessages: MessageRecord[] = [];
        if (data.messages?.create) {
          const message = createMessageRecord({
            conversationId: conversation.id,
            senderId: data.messages.create.senderId,
            body: data.messages.create.body,
            clientMessageId: data.messages.create.clientMessageId,
          });
          createdMessages.push(message);
        }

        const included = include?.messages
          ? sortMessages(
              createdMessages,
              include.messages.orderBy?.createdAt ?? 'asc',
            ).slice(0, include.messages.take ?? createdMessages.length)
          : createdMessages;

        return { ...conversation, messages: included };
      },
      findMany: async ({
        where,
        orderBy,
        take,
        cursor,
        skip,
      }: {
        where?: { customerId?: string; status?: ConversationStatus };
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
        take?: number;
        cursor?: { id: string };
        skip?: number;
      }): Promise<ConversationRecord[]> => {
        let rows = conversations.filter((conversation) => {
          if (where?.customerId && conversation.customerId !== where.customerId) {
            return false;
          }
          if (where?.status && conversation.status !== where.status) {
            return false;
          }
          return true;
        });

        rows = sortConversations(rows, orderBy);
        rows = applyCursor(rows, cursor?.id, skip);
        return typeof take === 'number' ? rows.slice(0, take) : rows;
      },
      findUnique: async ({
        where,
      }: {
        where: { id: string };
      }): Promise<ConversationRecord | null> => {
        return (
          conversations.find((conversation) => conversation.id === where.id) ?? null
        );
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { status?: ConversationStatus; updatedAt?: Date };
      }): Promise<ConversationRecord> => {
        const conversation = conversations.find((row) => row.id === where.id);
        if (!conversation) {
          throw notFoundError('Conversation');
        }
        if (data.status) {
          conversation.status = data.status;
        }
        conversation.updatedAt = data.updatedAt ?? now();
        return conversation;
      },
    },
    message: {
      findUnique: async ({
        where,
      }: {
        where: {
          id?: string;
          conversationId_clientMessageId?: {
            conversationId: string;
            clientMessageId: string;
          };
        };
      }): Promise<MessageRecord | null> => {
        if (where.id) {
          return messages.find((message) => message.id === where.id) ?? null;
        }
        const compound = where.conversationId_clientMessageId;
        if (compound) {
          return (
            messages.find(
              (message) =>
                message.conversationId === compound.conversationId &&
                message.clientMessageId === compound.clientMessageId,
            ) ?? null
          );
        }
        return null;
      },
      findMany: async ({
        where,
        orderBy,
        take,
        cursor,
        skip,
      }: {
        where?: { conversationId?: string };
        orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>;
        take?: number;
        cursor?: { id: string };
        skip?: number;
      }): Promise<MessageRecord[]> => {
        let rows = messages.filter((message) => {
          if (
            where?.conversationId &&
            message.conversationId !== where.conversationId
          ) {
            return false;
          }
          return true;
        });
        rows = sortMessagesBy(rows, orderBy);
        rows = applyCursor(rows, cursor?.id, skip);
        return typeof take === 'number' ? rows.slice(0, take) : rows;
      },
      create: async ({
        data,
      }: {
        data: {
          conversationId: string;
          senderId: string;
          body: string;
          clientMessageId: string;
        };
      }): Promise<MessageRecord> => {
        return createMessageRecord(data);
      },
      updateMany: async ({
        where,
        data,
      }: {
        where?: {
          id?: { in?: string[] };
          conversationId?: string;
          senderId?: string | { not?: string };
          readAt?: Date | null;
        };
        data: { readAt?: Date | null };
      }): Promise<{ count: number }> => {
        let count = 0;
        for (const message of messages) {
          if (where?.id?.in && !where.id.in.includes(message.id)) {
            continue;
          }
          if (
            where?.conversationId &&
            message.conversationId !== where.conversationId
          ) {
            continue;
          }
          if (
            typeof where?.senderId === 'string' &&
            message.senderId !== where.senderId
          ) {
            continue;
          }
          if (
            where?.senderId &&
            typeof where.senderId === 'object' &&
            where.senderId.not &&
            message.senderId === where.senderId.not
          ) {
            continue;
          }
          if (where?.readAt === null && message.readAt !== null) {
            continue;
          }
          if (data.readAt !== undefined) {
            message.readAt = data.readAt;
          }
          count += 1;
        }
        return { count };
      },
    },
  };

  function createMessageRecord(data: {
    conversationId: string;
    senderId: string;
    body: string;
    clientMessageId: string;
  }): MessageRecord {
    const duplicate = messages.find(
      (message) =>
        message.conversationId === data.conversationId &&
        message.clientMessageId === data.clientMessageId,
    );
    if (duplicate) {
      throw uniqueError('Message.conversationId_clientMessageId');
    }

    const message: MessageRecord = {
      id: nextId('msg'),
      conversationId: data.conversationId,
      senderId: data.senderId,
      body: data.body,
      clientMessageId: data.clientMessageId,
      readAt: null,
      createdAt: now(),
    };
    messages.push(message);
    return message;
  }

  return db as unknown as MemoryPrisma;
}

function sortConversations(
  rows: ConversationRecord[],
  orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>,
): ConversationRecord[] {
  const createdAtDir = orderBy?.[0]?.createdAt ?? 'desc';
  const idDir = orderBy?.[1]?.id ?? createdAtDir;
  return [...rows].sort((left, right) => {
    const created = left.createdAt.getTime() - right.createdAt.getTime();
    if (created !== 0) {
      return createdAtDir === 'asc' ? created : -created;
    }
    const idCompare = left.id.localeCompare(right.id);
    return idDir === 'asc' ? idCompare : -idCompare;
  });
}

function sortMessages(
  rows: MessageRecord[],
  direction: 'asc' | 'desc',
): MessageRecord[] {
  return [...rows].sort((left, right) => {
    const created = left.createdAt.getTime() - right.createdAt.getTime();
    return direction === 'asc' ? created : -created;
  });
}

function sortMessagesBy(
  rows: MessageRecord[],
  orderBy?: Array<{ createdAt?: 'asc' | 'desc'; id?: 'asc' | 'desc' }>,
): MessageRecord[] {
  const createdAtDir = orderBy?.[0]?.createdAt ?? 'asc';
  const idDir = orderBy?.[1]?.id ?? createdAtDir;
  return [...rows].sort((left, right) => {
    const created = left.createdAt.getTime() - right.createdAt.getTime();
    if (created !== 0) {
      return createdAtDir === 'asc' ? created : -created;
    }
    const idCompare = left.id.localeCompare(right.id);
    return idDir === 'asc' ? idCompare : -idCompare;
  });
}

function applyCursor<T extends { id: string }>(
  rows: T[],
  cursorId: string | undefined,
  skip: number | undefined,
): T[] {
  if (!cursorId) {
    return rows;
  }
  const index = rows.findIndex((row) => row.id === cursorId);
  if (index === -1) {
    throw notFoundError('Cursor');
  }
  return rows.slice(index + (skip ?? 0));
}

function uniqueError(target: string): UniqueConstraintError {
  const error = new Error(
    `Unique constraint failed on ${target}`,
  ) as UniqueConstraintError;
  error.code = 'P2002';
  return error;
}

function notFoundError(target: string): NotFoundError {
  const error = new Error(`${target} not found`) as NotFoundError;
  error.code = 'P2025';
  return error;
}
