import {
  DraftCitationSchema,
  EditSummarySchema,
  type AiDraft,
  type Conversation,
  type KbDocument,
  type Message,
  type PublicUser,
} from '@resolveai/shared';
import type {
  AiDraftStatus,
  ConversationStatus,
  Role,
} from '../generated/prisma/enums.js';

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

type DraftRecord = {
  id: string;
  conversationId: string;
  triggerMessageId: string;
  draftText: string;
  citations: unknown;
  grounded: boolean;
  refusalReason: string | null;
  status: AiDraftStatus;
  finalText: string | null;
  latencyMs: number | null;
  tokenCost: number | null;
  confidence?: number | null;
  needsHuman?: boolean;
  editSummary?: unknown;
  reviewedById: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
};

type KbDocumentRecord = {
  id: string;
  title: string;
  source: string | null;
  content: string;
  createdAt: Date;
  updatedAt: Date;
};

export function serializeDraft(draft: DraftRecord): AiDraft {
  const citations = DraftCitationSchema.array().safeParse(draft.citations);
  const editSummary = EditSummarySchema.nullable().safeParse(draft.editSummary ?? null);

  return {
    id: draft.id,
    conversationId: draft.conversationId,
    triggerMessageId: draft.triggerMessageId,
    draftText: draft.draftText,
    citations: citations.success ? citations.data : [],
    grounded: draft.grounded,
    refusalReason: draft.refusalReason,
    status: draft.status,
    finalText: draft.finalText,
    latencyMs: draft.latencyMs,
    tokenCost: draft.tokenCost,
    confidence: draft.confidence ?? null,
    needsHuman: draft.needsHuman ?? false,
    editSummary: editSummary.success ? editSummary.data : null,
    reviewedById: draft.reviewedById,
    reviewedAt: draft.reviewedAt ? draft.reviewedAt.toISOString() : null,
    createdAt: draft.createdAt.toISOString(),
  };
}

export function serializeKbDocument(
  document: KbDocumentRecord,
  chunkCount: number,
): KbDocument {
  return {
    id: document.id,
    title: document.title,
    source: document.source,
    sourceType: document.source,
    content: document.content,
    chunkCount,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}
