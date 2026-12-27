import type { Conversation, Message, PublicUser } from '@resolveai/shared';
import type { ConversationStatus, Role } from '../generated/prisma/enums.js';

type UserRecord = {
  id: string;
  email: string;
  name: string;
  role: Role;
  createdAt: Date;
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

export function serializeUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    createdAt: user.createdAt.toISOString(),
  };
}

export function serializeConversation(conversation: ConversationRecord): Conversation {
  return {
    id: conversation.id,
    customerId: conversation.customerId,
    assignedAgentId: conversation.assignedAgentId,
    subject: conversation.subject,
    status: conversation.status,
    createdAt: conversation.createdAt.toISOString(),
    updatedAt: conversation.updatedAt.toISOString(),
  };
}

export function serializeMessage(message: MessageRecord): Message {
  return {
    id: message.id,
    conversationId: message.conversationId,
    senderId: message.senderId,
    body: message.body,
    clientMessageId: message.clientMessageId,
    readAt: message.readAt ? message.readAt.toISOString() : null,
    createdAt: message.createdAt.toISOString(),
  };
}
