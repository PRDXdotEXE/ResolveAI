import {
  type AiDraft,
  type EditAndSendDraftRequest,
  type Message,
  type RejectDraftRequest,
} from '@resolveai/shared';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { InboxServer } from '../realtime/emit.js';
import { emitDraftReady, emitDraftStale, emitMessageNew } from '../realtime/emit.js';
import { loadConversationForUser, type AuthedUser } from './conversations.js';
import { AppError } from './errors.js';
import { persistConversationMessage } from './messages.js';
import { stripCitationIds } from './rag/citationText.js';
import { summarizeEdit } from './rag/editDiff.js';
import { generateGroundedReply, learnedFromPayload } from './rag/generate.js';
import { canTransitionDraft } from './rag/transitions.js';
import type { AiRuntime } from './rag/types.js';
import { serializeDraft } from './serialize.js';
import { markPendingDraftsStale } from './staleDrafts.js';

const RECENT_MESSAGE_LIMIT = 20;

export async function generateConversationDraft(
  db: PrismaClient,
  ai: AiRuntime,
  user: AuthedUser,
  conversationId: string | undefined,
  io?: InboxServer,
): Promise<AiDraft> {
  const conversation = await loadConversationForUser(db, conversationId, user);
  const messages = await db.message.findMany({
    where: { conversationId: conversation.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  const latestCustomer = [...messages]
    .reverse()
    .find((message) => message.senderId === conversation.customerId);

  if (!latestCustomer) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'A customer message is required before generating a draft',
    );
  }

  const recent = messages.slice(-RECENT_MESSAGE_LIMIT);
  const senderIds = [...new Set(recent.map((message) => message.senderId))];
  const senders = await Promise.all(
    senderIds.map((id) => db.user.findUnique({ where: { id } })),
  );
  const roleById = new Map(
    senders
      .filter((sender): sender is NonNullable<typeof sender> => Boolean(sender))
      .map((sender) => [sender.id, sender.role]),
  );

  const generated = await generateGroundedReply(db, ai, {
    subject: conversation.subject,
    latestCustomerMessage: latestCustomer.body,
    conversationId: conversation.id,
    messages: recent.map((message) => ({
      role: roleById.get(message.senderId) ?? 'CUSTOMER',
      body: message.body,
    })),
  });
  const grounded = generated.grounded;
  const latencyMs = generated.latencyMs;
  const tokenCost =
    generated.promptTokens + generated.completionTokens > 0
      ? generated.promptTokens + generated.completionTokens
      : generated.shortCircuited
        ? 0
        : null;
  const generationMeta: Record<string, unknown> = {
    retrievedChunkIds: generated.retrieved.map((chunk) => chunk.id),
    shortCircuited: generated.shortCircuited,
    model: generated.model,
    promptTokens: generated.shortCircuited ? null : generated.promptTokens,
    completionTokens: generated.shortCircuited ? null : generated.completionTokens,
    learnedExampleIds: generated.learnedExamples.map((example) => example.id),
    learnedLessons: generated.learnedLessons.map((lesson) => lesson.lesson),
    learnedFrom: learnedFromPayload(generated.learnedExamples),
    route: generated.route,
  };

  await markPendingDraftsStale(db, conversation.id, io);

  const customerMessagesNow = await db.message.findMany({
    where: {
      conversationId: conversation.id,
      senderId: conversation.customerId,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const latestCustomerNow = customerMessagesNow[customerMessagesNow.length - 1];
  const outdated = latestCustomerNow?.id !== latestCustomer.id;

  const created = await db.aiDraft.create({
    data: {
      conversationId: conversation.id,
      triggerMessageId: latestCustomer.id,
      draftText: grounded.draftReply,
      citations: grounded.citations as Prisma.InputJsonValue,
      grounded: grounded.grounded,
      refusalReason: grounded.refusalReason,
      status: outdated ? 'STALE' : 'PENDING',
      latencyMs,
      tokenCost,
      confidence: grounded.confidence,
      needsHuman: grounded.needsHuman,
      generationMeta: generationMeta as Prisma.InputJsonValue,
    },
  });

  await reconcilePendingDrafts(db, conversation.id, io);

  const stored = (await db.aiDraft.findUnique({ where: { id: created.id } })) ?? created;
  const draft = serializeDraft(stored);
  if (draft.status === 'PENDING') {
    emitDraftReady(io, draft);
  } else if (draft.status === 'STALE') {
    emitDraftStale(io, conversation.id, [draft]);
  }
  return draft;
}

export async function listConversationDrafts(
  db: PrismaClient,
  user: AuthedUser,
  conversationId: string | undefined,
): Promise<AiDraft[]> {
  const conversation = await loadConversationForUser(db, conversationId, user);
  const rows = await db.aiDraft.findMany({
    where: { conversationId: conversation.id },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return rows.map(serializeDraft);
}

export async function approveDraft(
  db: PrismaClient,
  user: AuthedUser,
  draftId: string | undefined,
  io?: InboxServer,
): Promise<{ draft: AiDraft; message: Message }> {
  const draft = await loadPendingDraft(db, draftId);
  const citations = citationRefs(draft.citations);
  const finalText = customerFacingDraftText(draft.draftText, citations);
  await claimPendingDraft(db, draft.id, {
    status: 'APPROVED',
    finalText,
    editSummary: Prisma.JsonNull,
    reviewedById: user.id,
    reviewedAt: new Date(),
  });
  return sendReviewedDraft(db, user, draft, finalText, 'APPROVED', io);
}

export async function editAndSendDraft(
  db: PrismaClient,
  user: AuthedUser,
  draftId: string | undefined,
  input: EditAndSendDraftRequest,
  io?: InboxServer,
): Promise<{ draft: AiDraft; message: Message }> {
  const draft = await loadPendingDraft(db, draftId);
  const citations = citationRefs(draft.citations);
  const editedBody = customerFacingDraftText(input.editedBody, citations);
  const editSummary = summarizeEdit(draft.draftText, editedBody);
  await claimPendingDraft(db, draft.id, {
    status: 'EDITED',
    finalText: editedBody,
    editSummary: editSummary as Prisma.InputJsonValue,
    reviewedById: user.id,
    reviewedAt: new Date(),
  });
  return sendReviewedDraft(db, user, draft, editedBody, 'EDITED', io);
}

export async function rejectDraft(
  db: PrismaClient,
  user: AuthedUser,
  draftId: string | undefined,
  input: RejectDraftRequest,
): Promise<AiDraft> {
  const draft = await loadPendingDraft(db, draftId);
  const updated = await claimPendingDraft(db, draft.id, {
    status: 'REJECTED',
    refusalReason: input.reason ?? draft.refusalReason,
    rejectReason: input.reason ?? null,
    reviewedById: user.id,
    reviewedAt: new Date(),
  });
  return serializeDraft(updated);
}

async function sendReviewedDraft(
  db: PrismaClient,
  user: AuthedUser,
  draft: { id: string; conversationId: string },
  body: string,
  status: 'APPROVED' | 'EDITED',
  io?: InboxServer,
): Promise<{ draft: AiDraft; message: Message }> {
  const persisted = await persistConversationMessage(
    db,
    user,
    draft.conversationId,
    {
      body,
      clientMessageId: `draft:${draft.id}:${status.toLowerCase()}`,
    },
    io,
  );

  if (persisted.created) {
    emitMessageNew(io, persisted.message, persisted.senderRole);
  }

  const updated = await db.aiDraft.findUnique({ where: { id: draft.id } });
  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Draft not found');
  }

  return {
    draft: serializeDraft(updated),
    message: persisted.message,
  };
}

async function claimPendingDraft(
  db: PrismaClient,
  draftId: string,
  data: {
    status: 'APPROVED' | 'EDITED' | 'REJECTED';
    finalText?: string;
    editSummary?: Prisma.InputJsonValue | typeof Prisma.JsonNull;
    refusalReason?: string | null;
    rejectReason?: string | null;
    reviewedById: string;
    reviewedAt: Date;
  },
) {
  const claimed = await db.aiDraft.updateMany({
    where: { id: draftId, status: 'PENDING' },
    data,
  });
  if (claimed.count !== 1) {
    throw new AppError(
      409,
      'CONFLICT',
      'Only PENDING drafts can be approved, edited, or rejected',
    );
  }

  const updated = await db.aiDraft.findUnique({ where: { id: draftId } });
  if (!updated) {
    throw new AppError(404, 'NOT_FOUND', 'Draft not found');
  }
  return updated;
}

async function reconcilePendingDrafts(
  db: PrismaClient,
  conversationId: string,
  io?: InboxServer,
): Promise<void> {
  const pending = await db.aiDraft.findMany({
    where: { conversationId, status: 'PENDING' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const extras = pending.slice(1);
  if (extras.length === 0) {
    return;
  }

  await db.aiDraft.updateMany({
    where: {
      conversationId,
      status: 'PENDING',
      id: { in: extras.map((draft) => draft.id) },
    },
    data: { status: 'STALE' },
  });
  emitDraftStale(
    io,
    conversationId,
    extras.map((draft) => serializeDraft({ ...draft, status: 'STALE' })),
  );
}

function citationRefs(citations: unknown): Array<{ chunkId: string }> {
  if (!Array.isArray(citations)) {
    return [];
  }
  return citations.flatMap((citation) => {
    if (
      citation &&
      typeof citation === 'object' &&
      'chunkId' in citation &&
      typeof citation.chunkId === 'string'
    ) {
      return [{ chunkId: citation.chunkId }];
    }
    return [];
  });
}

function customerFacingDraftText(
  text: string,
  citations: Array<{ chunkId: string }>,
): string {
  const cleaned = stripCitationIds(text, citations);
  if (!cleaned) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'The reply is empty after removing citation ids',
    );
  }
  return cleaned;
}

async function loadPendingDraft(db: PrismaClient, draftId: string | undefined) {
  if (!draftId) {
    throw new AppError(404, 'NOT_FOUND', 'Draft not found');
  }

  const draft = await db.aiDraft.findUnique({ where: { id: draftId } });
  if (!draft) {
    throw new AppError(404, 'NOT_FOUND', 'Draft not found');
  }

  if (!canTransitionDraft(draft.status, 'APPROVED')) {
    throw new AppError(
      409,
      'CONFLICT',
      'Only PENDING drafts can be approved, edited, or rejected',
    );
  }

  return draft;
}
