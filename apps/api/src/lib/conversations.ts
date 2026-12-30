import type { UserRole } from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { AppError } from './errors.js';

export type AuthedUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
};

export function conversationRoom(conversationId: string): string {
  return `conv:${conversationId}`;
}

export const AGENTS_ROOM = 'agents';

export async function loadConversationForUser(
  db: PrismaClient,
  conversationId: string | undefined,
  user: AuthedUser,
) {
  if (!conversationId) {
    throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  }

  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
  });

  if (!conversation) {
    throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  }

  if (user.role === 'CUSTOMER' && conversation.customerId !== user.id) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation');
  }

  return conversation;
}

export function canAccessAgentsRoom(role: UserRole): boolean {
  return role === 'AGENT' || role === 'ADMIN';
}

export async function withLockedConversation<T>(
  db: PrismaClient,
  conversationId: string,
  work: (tx: PrismaClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`
      SELECT id
      FROM "Conversation"
      WHERE id = ${conversationId}
      FOR UPDATE
    `;
    return work(tx as PrismaClient);
  });
}
