import {
  DraftCitationSchema,
  DraftRouteSchema,
  EditSummarySchema,
  EvalCategoryMetricsSchema,
  EvalRouteMetricsSchema,
  LearnedFromExampleSchema,
  RouteModeSchema,
  RouteReasonSchema,
  type AiDraft,
  type Conversation,
  type EvalCase,
  type EvalCaseCategory,
  type EvalCaseOutcome,
  type EvalCaseResult,
  type EvalErrorKind,
  type EvalRunDetail,
  type EvalRunSummary,
  type KbDocument,
  type Message,
  type PublicUser,
} from '@resolveai/shared';
import type {
  AiDraftStatus,
  ConversationStatus,
  EvalExpectedBehavior,
  EvalRunStatus,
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
  generationMeta?: unknown;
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
  const learnedFrom = LearnedFromExampleSchema.array().safeParse(
    readLearnedFrom(draft.generationMeta),
  );
  const route = DraftRouteSchema.nullable().safeParse(readRoute(draft.generationMeta));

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
    learnedFrom: learnedFrom.success ? learnedFrom.data : [],
    route: route.success ? route.data : null,
    reviewedById: draft.reviewedById,
    reviewedAt: draft.reviewedAt ? draft.reviewedAt.toISOString() : null,
    createdAt: draft.createdAt.toISOString(),
  };
}

function readLearnedFrom(generationMeta: unknown): unknown {
  if (!generationMeta || typeof generationMeta !== 'object') {
    return [];
  }
  if ('learnedFrom' in generationMeta) {
    return generationMeta.learnedFrom;
  }
  return [];
}

function readRoute(generationMeta: unknown): unknown {
  if (!generationMeta || typeof generationMeta !== 'object') {
    return null;
  }
  if ('route' in generationMeta) {
    return generationMeta.route;
  }
  return null;
}

type EvalCaseRecord = {
  id: string;
  name: string;
  question: string;
  expectedBehavior: EvalExpectedBehavior;
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
  category?: EvalCaseCategory;
  createdAt: Date;
  updatedAt: Date;
};

type EvalRunRecord = {
  id: string;
  promptVersion: string;
  chatModel: string;
  embeddingModel: string;
  routeMode?: string;
  status: EvalRunStatus;
  totalCases: number;
  scoredCases?: number;
  passedCases: number;
  failedCases?: number;
  erroredCases?: number;
  avgGroundedness: number | null;
  avgRelevance: number | null;
  retrievalRecall?: number | null;
  citationAccuracy: number | null;
  keyPointCoverage?: number | null;
  refusalAccuracy: number | null;
  categoryBreakdown?: unknown;
  routeBreakdown?: unknown;
  fallbackRate?: number | null;
  avgLatencyMs: number | null;
  p95LatencyMs: number | null;
  totalInputTokens: number;
  totalOutputTokens: number;
  estimatedCostUsd: number;
  createdById: string;
  createdAt: Date;
  completedAt: Date | null;
};

type EvalCaseResultRecord = {
  id: string;
  runId: string;
  caseId: string;
  caseName: string;
  question: string;
  expectedBehavior: EvalExpectedBehavior;
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
  category?: EvalCaseCategory;
  draftReply: string;
  shouldRefuse: boolean;
  confidence: number;
  citations: unknown;
  groundednessScore: number | null;
  relevanceScore: number | null;
  citationCorrect: boolean;
  refusalCorrect: boolean;
  retrievalRecall?: number | null;
  keyPointCoverage?: number | null;
  judgeReasoning: string | null;
  outcome?: EvalCaseOutcome;
  passed: boolean;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  error: string | null;
  errorKind?: EvalErrorKind | null;
  routeTier?: string | null;
  routeModel?: string | null;
  routeFallback?: boolean;
  routeReasons?: unknown;
};

export function serializeEvalCase(evalCase: EvalCaseRecord): EvalCase {
  return {
    id: evalCase.id,
    name: evalCase.name,
    question: evalCase.question,
    expectedBehavior: evalCase.expectedBehavior,
    expectedDocTitle: evalCase.expectedDocTitle,
    expectedKeyPoints: evalCase.expectedKeyPoints,
    category: evalCase.category ?? 'CORE',
    createdAt: evalCase.createdAt.toISOString(),
    updatedAt: evalCase.updatedAt.toISOString(),
  };
}

export function serializeEvalRunSummary(run: EvalRunRecord): EvalRunSummary {
  return {
    id: run.id,
    promptVersion: run.promptVersion,
    chatModel: run.chatModel,
    embeddingModel: run.embeddingModel,
    routeMode: parseRouteMode(run.routeMode),
    status: run.status,
    totalCases: run.totalCases,
    scoredCases: run.scoredCases ?? Math.max(0, run.totalCases - (run.erroredCases ?? 0)),
    passedCases: run.passedCases,
    failedCases:
      run.failedCases ??
      Math.max(0, (run.scoredCases ?? run.totalCases) - run.passedCases),
    erroredCases: run.erroredCases ?? 0,
    avgGroundedness: run.avgGroundedness,
    avgRelevance: run.avgRelevance,
    retrievalRecall: run.retrievalRecall ?? null,
    citationAccuracy: run.citationAccuracy,
    keyPointCoverage: run.keyPointCoverage ?? null,
    refusalAccuracy: run.refusalAccuracy,
    categoryBreakdown: parseCategoryBreakdown(run.categoryBreakdown),
    routeBreakdown: parseRouteBreakdown(run.routeBreakdown),
    fallbackRate: run.fallbackRate ?? null,
    avgLatencyMs: run.avgLatencyMs,
    p95LatencyMs: run.p95LatencyMs,
    totalInputTokens: run.totalInputTokens,
    totalOutputTokens: run.totalOutputTokens,
    estimatedCostUsd: run.estimatedCostUsd,
    createdById: run.createdById,
    createdAt: run.createdAt.toISOString(),
    completedAt: run.completedAt ? run.completedAt.toISOString() : null,
  };
}

export function serializeEvalCaseResult(result: EvalCaseResultRecord): EvalCaseResult {
  const citations = DraftCitationSchema.array().safeParse(result.citations);
  return {
    id: result.id,
    runId: result.runId,
    caseId: result.caseId,
    caseName: result.caseName,
    question: result.question,
    expectedBehavior: result.expectedBehavior,
    expectedDocTitle: result.expectedDocTitle,
    expectedKeyPoints: result.expectedKeyPoints,
    category: result.category ?? 'CORE',
    draftReply: result.draftReply,
    shouldRefuse: result.shouldRefuse,
    confidence: result.confidence,
    citations: citations.success ? citations.data : [],
    groundednessScore: result.groundednessScore,
    relevanceScore: result.relevanceScore,
    citationCorrect: result.citationCorrect,
    refusalCorrect: result.refusalCorrect,
    retrievalRecall: result.retrievalRecall ?? null,
    keyPointCoverage: result.keyPointCoverage ?? null,
    judgeReasoning: result.judgeReasoning,
    outcome:
      result.outcome ??
      (result.error ? 'ERRORED' : result.passed ? 'PASSED' : 'FAILED'),
    passed: result.passed,
    latencyMs: result.latencyMs,
    inputTokens: result.inputTokens,
    outputTokens: result.outputTokens,
    estimatedCostUsd: result.estimatedCostUsd,
    error: result.error,
    errorKind: result.errorKind ?? (result.error ? 'PROVIDER' : null),
    routeTier:
      result.routeTier === 'FAST' || result.routeTier === 'STRONG'
        ? result.routeTier
        : null,
    routeModel: result.routeModel ?? null,
    routeFallback: result.routeFallback ?? false,
    routeReasons: parseRouteReasons(result.routeReasons),
  };
}

function parseCategoryBreakdown(value: unknown) {
  const parsed = EvalCategoryMetricsSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
}

function parseRouteBreakdown(value: unknown) {
  const parsed = EvalRouteMetricsSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
}

function parseRouteMode(value: unknown) {
  const parsed = RouteModeSchema.safeParse(value);
  return parsed.success ? parsed.data : 'ROUTER';
}

function parseRouteReasons(value: unknown) {
  const parsed = RouteReasonSchema.array().safeParse(value);
  return parsed.success ? parsed.data : [];
}

export function serializeEvalRunDetail(
  run: EvalRunRecord,
  results: EvalCaseResultRecord[],
): EvalRunDetail {
  return {
    ...serializeEvalRunSummary(run),
    results: results.map((result) => serializeEvalCaseResult(result)),
  };
}

const KB_SOURCE_TYPES = new Set(['MANUAL', 'UPLOAD', 'SEED', 'URL']);

export function serializeKbDocument(
  document: KbDocumentRecord,
  chunkCount: number,
): KbDocument {
  const sourceType =
    document.source && KB_SOURCE_TYPES.has(document.source)
      ? document.source
      : document.source
        ? 'URL'
        : null;
  return {
    id: document.id,
    title: document.title,
    source: document.source,
    sourceType,
    content: document.content,
    chunkCount,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}
