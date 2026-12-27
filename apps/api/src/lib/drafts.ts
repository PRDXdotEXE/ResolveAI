import {
  type AiDraft,
  type EditAndSendDraftRequest,
  type Message,
  type RejectDraftRequest,
} from '@resolveai/shared';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { InboxServer } from '../realtime/emit.js';
import { emitDraftReady, emitMessageNew } from '../realtime/emit.js';
import { loadConversationForUser, type AuthedUser } from './conversations.js';
import { AppError } from './errors.js';
import { persistConversationMessage } from './messages.js';
import {
  groundDraftCitations,
  parseGeminiDraftOutput,
  refusalDraft,
} from './rag/citations.js';
import { summarizeEdit } from './rag/editDiff.js';
import { buildDraftPrompt } from './rag/prompt.js';
import { retrieveSimilarChunks } from './rag/retrieve.js';
import { withTimeout } from './rag/timeout.js';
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

  const [queryEmbedding] = await withTimeout(ai.timeoutMs, (signal) =>
    ai.embeddings.embed([latestCustomer.body], signal),
  );
  if (!queryEmbedding) {
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'Embedding provider returned no query vector',
    );
  }

  const retrieved = await retrieveSimilarChunks(db, queryEmbedding, {
    topK: ai.topK,
    minSimilarity: ai.minSimilarity,
  });

  const started = Date.now();
  let grounded = refusalDraft(
    'No knowledge-base chunks met the similarity threshold for this question.',
  );
  let latencyMs = 0;
  let tokenCost: number | null = 0;
  let generationMeta: Record<string, unknown> = {
    retrievedChunkIds: retrieved.map((chunk) => chunk.id),
    shortCircuited: retrieved.length === 0,
  };

  if (retrieved.length > 0) {
    const prompt = buildDraftPrompt({
      subject: conversation.subject,
      messages: recent.map((message) => ({
        role: roleById.get(message.senderId) ?? 'CUSTOMER',
        body: message.body,
      })),
      latestCustomerMessage: latestCustomer.body,
      chunks: retrieved.map((chunk) => ({
        id: chunk.id,
        documentTitle: chunk.documentTitle,
        content: chunk.content,
      })),
    });

    try {
      const generated = await withTimeout(ai.timeoutMs, (signal) =>
        ai.llm.generateDraft(prompt, signal),
      );
      latencyMs = generated.latencyMs;
      tokenCost = generated.tokenCost;
      generationMeta = {
        ...generationMeta,
        shortCircuited: false,
        model: generated.model,
        promptTokens: generated.promptTokens,
        completionTokens: generated.completionTokens,
        promptChars: prompt.length,
      };

      try {
        grounded = groundDraftCitations(
          parseGeminiDraftOutput(generated.raw),
          retrieved,
        );
      } catch {
        grounded = refusalDraft(
          'The model returned a draft that failed structured validation.',
        );
      }
    } catch (error) {
      if (error instanceof AppError) {
        throw error;
      }
      throw new AppError(502, 'AI_PROVIDER_ERROR', 'Failed to generate an AI draft');
    }
  } else {
    latencyMs = Math.max(1, Date.now() - started);
  }

  await markPendingDraftsStale(db, conversation.id, io);

  const created = await db.aiDraft.create({
    data: {
      conversationId: conversation.id,
      triggerMessageId: latestCustomer.id,
      draftText: grounded.draftReply,
      citations: grounded.citations as Prisma.InputJsonValue,
      grounded: grounded.grounded,
      refusalReason: grounded.refusalReason,
      status: 'PENDING',
      latencyMs,
      tokenCost,
      confidence: grounded.confidence,
      needsHuman: grounded.needsHuman,
      generationMeta: generationMeta as Prisma.InputJsonValue,
    },
  });

  const draft = serializeDraft(created);
  emitDraftReady(io, draft);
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
  return sendReviewedDraft(db, user, draft, draft.draftText, 'APPROVED', io);
}

export async function editAndSendDraft(
  db: PrismaClient,
  user: AuthedUser,
  draftId: string | undefined,
  input: EditAndSendDraftRequest,
  io?: InboxServer,
): Promise<{ draft: AiDraft; message: Message }> {
  const draft = await loadPendingDraft(db, draftId);
  const editSummary = summarizeEdit(draft.draftText, input.editedBody);
  return sendReviewedDraft(
    db,
    user,
    draft,
    input.editedBody,
    'EDITED',
    io,
    editSummary,
  );
}

export async function rejectDraft(
  db: PrismaClient,
  user: AuthedUser,
  draftId: string | undefined,
  input: RejectDraftRequest,
): Promise<AiDraft> {
  const draft = await loadPendingDraft(db, draftId);
  const updated = await db.aiDraft.update({
    where: { id: draft.id },
    data: {
      status: 'REJECTED',
      refusalReason: input.reason ?? draft.refusalReason,
      reviewedById: user.id,
      reviewedAt: new Date(),
    },
  });
  return serializeDraft(updated);
}

async function sendReviewedDraft(
  db: PrismaClient,
  user: AuthedUser,
  draft: { id: string; conversationId: string; status: string },
  body: string,
  status: 'APPROVED' | 'EDITED',
  io?: InboxServer,
  editSummary?: ReturnType<typeof summarizeEdit>,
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

  const updated = await db.aiDraft.update({
    where: { id: draft.id },
    data: {
      status,
      finalText: body,
      editSummary: editSummary
        ? (editSummary as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      reviewedById: user.id,
      reviewedAt: new Date(),
    },
  });

  return {
    draft: serializeDraft(updated),
    message: persisted.message,
  };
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
