import {
  GeminiReplyLabelOutputSchema,
  ReplyExampleCategorySchema,
  type ReplyExample,
  type ReplyExampleCategory,
  type ReplyExampleListQuery,
  type ReplyExampleOutcome,
  type UpdateReplyExampleRequest,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { AppError } from './errors.js';
import { summarizeEdit } from './rag/editDiff.js';
import { redactPersonalDetails } from './rag/redact.js';
import { toVectorLiteral } from './rag/similarity.js';
import { withTimeout } from './rag/timeout.js';
import type { AiRuntime } from './rag/types.js';

export const REPLY_EXAMPLE_LABEL_MARKER = 'REPLY_EXAMPLE_LABEL';

const LABELABLE_STATUSES = new Set(['APPROVED', 'EDITED', 'REJECTED']);

type ReplyExampleRecord = {
  id: string;
  draftId: string;
  conversationId: string;
  customerMessage: string;
  originalDraft: string;
  sentReply: string | null;
  outcome: ReplyExampleOutcome;
  category: ReplyExampleCategory;
  lesson: string | null;
  rejectReason: string | null;
  changeRatio: number;
  active: boolean;
  labeledAt: Date;
  createdAt: Date;
};

export function enqueueReplyExampleLabeling(
  db: PrismaClient,
  ai: AiRuntime,
  draftId: string,
): void {
  setImmediate(() => {
    void labelReviewedDraft(db, ai, draftId).catch(() => undefined);
  });
}

export async function labelReviewedDraft(
  db: PrismaClient,
  ai: AiRuntime,
  draftId: string,
): Promise<ReplyExample | null> {
  const draft = await db.aiDraft.findUnique({ where: { id: draftId } });
  if (!draft || !isLabelableStatus(draft.status)) {
    return null;
  }

  const trigger = await db.message.findUnique({
    where: { id: draft.triggerMessageId },
  });
  const customerMessage = trigger?.body ?? '';
  const outcome = draft.status;
  const sentReply = outcome === 'REJECTED' ? null : draft.finalText;
  const rejectReason =
    outcome === 'REJECTED' ? (draft.rejectReason ?? null) : null;
  const changeRatio = changeRatioFor(outcome, draft.draftText, draft.finalText, draft.editSummary);

  const labeled =
    outcome === 'APPROVED'
      ? { category: 'NONE' as const, lesson: null }
      : await classifyEdit(ai, {
          customerMessage,
          originalDraft: draft.draftText,
          finalText: sentReply,
          rejectReason,
          outcome,
        });

  const labeledAt = new Date();
  const stored = await db.replyExample.upsert({
    where: { draftId: draft.id },
    create: {
      draftId: draft.id,
      conversationId: draft.conversationId,
      customerMessage,
      sentReply,
      outcome,
      category: labeled.category,
      lesson: labeled.lesson ? redactPersonalDetails(labeled.lesson) : null,
      rejectReason,
      changeRatio,
      active: true,
      labeledAt,
    },
    update: {
      conversationId: draft.conversationId,
      customerMessage,
      sentReply,
      outcome,
      category: labeled.category,
      lesson: labeled.lesson ? redactPersonalDetails(labeled.lesson) : null,
      rejectReason,
      changeRatio,
      labeledAt,
    },
  });

  await persistQuestionEmbedding(db, ai, stored.id, customerMessage);
  return serializeReplyExample({ ...stored, originalDraft: draft.draftText });
}

export async function listReplyExamples(
  db: PrismaClient,
  query: ReplyExampleListQuery,
): Promise<{ examples: ReplyExample[]; nextCursor: string | null }> {
  const cursorRow = query.cursor
    ? await db.replyExample.findUnique({ where: { id: query.cursor } })
    : null;
  if (query.cursor && !cursorRow) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cursor');
  }

  const filters = {
    ...(query.category ? { category: query.category } : {}),
    ...(query.outcome ? { outcome: query.outcome } : {}),
    ...(query.active === undefined ? {} : { active: query.active }),
  };
  const cursorFilter = cursorRow
    ? {
        OR: [
          { createdAt: { lt: cursorRow.createdAt } },
          { createdAt: cursorRow.createdAt, id: { lt: cursorRow.id } },
        ],
      }
    : undefined;

  const rows = await db.replyExample.findMany({
    where: cursorFilter ? { AND: [filters, cursorFilter] } : filters,
    include: { draft: { select: { draftText: true } } },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: query.limit + 1,
  });
  const hasMore = rows.length > query.limit;
  const page = hasMore ? rows.slice(0, query.limit) : rows;
  const last = page[page.length - 1];
  return {
    examples: page.map((row) =>
      serializeReplyExample({
        ...row,
        originalDraft: row.draft.draftText,
      }),
    ),
    nextCursor: hasMore && last ? last.id : null,
  };
}

export async function updateReplyExample(
  db: PrismaClient,
  exampleId: string | undefined,
  input: UpdateReplyExampleRequest,
): Promise<ReplyExample> {
  if (!exampleId) {
    throw new AppError(404, 'NOT_FOUND', 'Reply example not found');
  }

  const existing = await db.replyExample.findUnique({ where: { id: exampleId } });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Reply example not found');
  }

  const updated = await db.replyExample.update({
    where: { id: exampleId },
    data: { active: input.active },
    include: { draft: { select: { draftText: true } } },
  });
  return serializeReplyExample({
    ...updated,
    originalDraft: updated.draft.draftText,
  });
}

export function serializeReplyExample(row: ReplyExampleRecord): ReplyExample {
  return {
    id: row.id,
    draftId: row.draftId,
    conversationId: row.conversationId,
    customerMessage: row.customerMessage,
    originalDraft: row.originalDraft,
    sentReply: row.sentReply,
    outcome: row.outcome,
    category: row.category,
    lesson: row.lesson,
    rejectReason: row.rejectReason,
    changeRatio: row.changeRatio,
    active: row.active,
    labeledAt: row.labeledAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
  };
}

export function fallbackLabel(input: {
  outcome: ReplyExampleOutcome;
  rejectReason: string | null;
}): { category: ReplyExampleCategory; lesson: string | null } {
  if (input.outcome === 'APPROVED') {
    return { category: 'NONE', lesson: null };
  }
  return {
    category: categoryFromRejectReason(input.rejectReason) ?? 'NONE',
    lesson: null,
  };
}

export function categoryFromRejectReason(
  reason: string | null,
): ReplyExampleCategory | null {
  if (!reason) {
    return null;
  }
  const normalized = reason.trim().toLowerCase();
  if (normalized === 'wrong info' || normalized.includes('wrong info')) {
    return 'WRONG_FACT';
  }
  if (normalized === 'wrong tone' || normalized.includes('tone')) {
    return 'TONE';
  }
  if (normalized === 'missing info' || normalized.includes('missing')) {
    return 'MISSING_INFO';
  }
  if (normalized === 'too long' || normalized.includes('too long')) {
    return 'TOO_LONG';
  }
  if (normalized === 'policy issue' || normalized.includes('policy')) {
    return 'POLICY';
  }
  return null;
}

async function classifyEdit(
  ai: AiRuntime,
  input: {
    customerMessage: string;
    originalDraft: string;
    finalText: string | null;
    rejectReason: string | null;
    outcome: ReplyExampleOutcome;
  },
): Promise<{ category: ReplyExampleCategory; lesson: string | null }> {
  try {
    const generated = await withTimeout(ai.timeoutMs, (signal) =>
      ai.llm.generateDraft(buildLabelPrompt(input), signal),
    );
    return parseLabelOutput(generated.raw);
  } catch {
    return fallbackLabel({
      outcome: input.outcome,
      rejectReason: input.rejectReason,
    });
  }
}

export function parseLabelOutput(raw: unknown): {
  category: ReplyExampleCategory;
  lesson: string | null;
} {
  const candidate = typeof raw === 'string' ? parseJson(raw) : raw;
  const parsed = GeminiReplyLabelOutputSchema.safeParse(candidate);
  if (!parsed.success) {
    throw new AppError(502, 'AI_INVALID_RESPONSE', 'Label output was invalid');
  }
  return {
    category: parsed.data.category,
    lesson: parsed.data.lesson ?? null,
  };
}

export function buildLabelPrompt(input: {
  customerMessage: string;
  originalDraft: string;
  finalText: string | null;
  rejectReason: string | null;
  outcome: ReplyExampleOutcome;
}): string {
  return [
    REPLY_EXAMPLE_LABEL_MARKER,
    'Classify how a human support agent changed or rejected an AI draft.',
    'Return JSON only with keys category and lesson.',
    `Allowed category values: ${ReplyExampleCategorySchema.options.join(', ')}.`,
    'lesson must be one short sentence a later draft can follow, or null.',
    `Outcome: ${input.outcome}`,
    `Customer message: ${redactPersonalDetails(input.customerMessage)}`,
    `Original draft: ${redactPersonalDetails(input.originalDraft)}`,
    `Final reply: ${redactPersonalDetails(input.finalText ?? '(none)')}`,
    `Reject reason: ${redactPersonalDetails(input.rejectReason ?? '(none)')}`,
  ].join('\n');
}

async function persistQuestionEmbedding(
  db: PrismaClient,
  ai: AiRuntime,
  exampleId: string,
  customerMessage: string,
): Promise<void> {
  if (!customerMessage.trim()) {
    return;
  }

  try {
    const [embedding] = await withTimeout(ai.timeoutMs, (signal) =>
      ai.embeddings.embed([customerMessage], signal),
    );
    if (!embedding) {
      return;
    }
    const vectorLiteral = toVectorLiteral(embedding);
    await db.$executeRaw`
      UPDATE "ReplyExample"
      SET "questionEmbedding" = ${vectorLiteral}::vector
      WHERE id = ${exampleId}
    `;
  } catch {
    return;
  }
}

function changeRatioFor(
  outcome: ReplyExampleOutcome,
  draftText: string,
  finalText: string | null,
  editSummary: unknown,
): number {
  if (outcome === 'APPROVED') {
    return 0;
  }
  if (outcome === 'REJECTED') {
    return 1;
  }
  if (
    editSummary &&
    typeof editSummary === 'object' &&
    'changeRatio' in editSummary &&
    typeof editSummary.changeRatio === 'number'
  ) {
    return Math.min(1, Math.max(0, editSummary.changeRatio));
  }
  return summarizeEdit(draftText, finalText ?? '').changeRatio;
}

function isLabelableStatus(
  status: string,
): status is ReplyExampleOutcome {
  return LABELABLE_STATUSES.has(status);
}

function parseJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  try {
    return JSON.parse(fenced?.[1] ?? trimmed);
  } catch {
    return null;
  }
}
