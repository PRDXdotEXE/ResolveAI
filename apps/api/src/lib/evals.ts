import type {
  CreateEvalCaseRequest,
  CreateEvalRunRequest,
  EvalCase,
  EvalCaseCategory,
  EvalRunDetail,
  EvalRunSummary,
  RouteMode,
} from '@resolveai/shared';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { AuthedUser } from './conversations.js';
import { AppError } from './errors.js';
import { mapWithConcurrency } from './evals/concurrency.js';
import { estimateEvalCostUsd } from './evals/cost.js';
import { classifyEvalError, isRetryableEvalError } from './evals/errors.js';
import { goldenCaseById } from './evals/goldenCases.js';
import { judgeEvalCase } from './evals/judge.js';
import { aggregateRunMetrics, type AggregateCase } from './evals/aggregate.js';
import { isOfflineDemoRuntime } from './evals/replayMetrics.js';
import { didRefuse, scoreEvalCase, type CitedChunk } from './evals/score.js';
import { createKbDocument, deleteKbDocument } from './kb.js';
import { generateGroundedReply } from './rag/generate.js';
import { forceTierFromMode } from './rag/router.js';
import type { RetrievedChunk } from './rag/retrieve.js';
import type { AiRuntime } from './rag/types.js';
import {
  serializeEvalCase,
  serializeEvalRunDetail,
  serializeEvalRunSummary,
} from './serialize.js';

const FAKE_EVAL_CONCURRENCY = 3;
const LIVE_EVAL_CONCURRENCY = 1;
const LIVE_EVAL_RETRY_ATTEMPTS = 4;
const DEFAULT_PROMPT_VERSION = 'v3-learning';

export async function listEvalCases(db: PrismaClient): Promise<EvalCase[]> {
  const rows = await db.evalCase.findMany({
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  return rows.map(serializeEvalCase);
}

export async function createEvalCase(
  db: PrismaClient,
  input: CreateEvalCaseRequest,
): Promise<EvalCase> {
  const created = await db.evalCase.create({
    data: {
      name: input.name,
      question: input.question,
      expectedBehavior: input.expectedBehavior,
      expectedDocTitle: input.expectedDocTitle ?? null,
      expectedKeyPoints: input.expectedKeyPoints,
      category: input.category ?? 'CORE',
    },
  });
  return serializeEvalCase(created);
}

export async function deleteEvalCase(
  db: PrismaClient,
  caseId: string | undefined,
): Promise<void> {
  if (!caseId) {
    throw new AppError(404, 'NOT_FOUND', 'Eval case not found');
  }

  const existing = await db.evalCase.findUnique({ where: { id: caseId } });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Eval case not found');
  }

  await db.evalCase.delete({ where: { id: caseId } });
}

export async function listEvalRuns(db: PrismaClient): Promise<EvalRunSummary[]> {
  const rows = await db.evalRun.findMany({
    where: { kind: 'GOLDEN' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return rows.map(serializeEvalRunSummary);
}

export async function getEvalRun(
  db: PrismaClient,
  runId: string | undefined,
): Promise<EvalRunDetail> {
  if (!runId) {
    throw new AppError(404, 'NOT_FOUND', 'Eval run not found');
  }

  const run = await db.evalRun.findUnique({ where: { id: runId } });
  if (!run || run.kind === 'REPLAY') {
    throw new AppError(404, 'NOT_FOUND', 'Eval run not found');
  }

  return loadEvalRunDetail(db, run);
}

export async function executeEvalRun(
  db: PrismaClient,
  ai: AiRuntime,
  user: AuthedUser,
  input: CreateEvalRunRequest,
): Promise<EvalRunDetail> {
  const cases = await loadCasesForRun(db, input.caseIds);
  if (cases.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'No eval cases are available to run');
  }

  const liveGemini = !isOfflineDemoRuntime(ai);
  const routeMode: RouteMode = input.routeMode ?? 'ROUTER';
  const run = await db.evalRun.create({
    data: {
      kind: 'GOLDEN',
      promptVersion: input.promptVersion ?? DEFAULT_PROMPT_VERSION,
      chatModel: chatModelLabel(ai, routeMode),
      embeddingModel: ai.embeddingModel,
      routeMode,
      status: 'RUNNING',
      totalCases: cases.length,
      createdById: user.id,
    },
  });

  try {
    const results = await mapWithConcurrency(
      cases,
      liveGemini ? LIVE_EVAL_CONCURRENCY : FAKE_EVAL_CONCURRENCY,
      (evalCase) =>
        evaluateCase(
          db,
          ai,
          run.id,
          evalCase,
          run.promptVersion,
          liveGemini,
          routeMode,
        ),
    );

    const metrics = aggregateRunMetrics(results);
    const completed = await db.evalRun.update({
      where: { id: run.id },
      data: {
        ...metrics,
        categoryBreakdown: metrics.categoryBreakdown as Prisma.InputJsonValue,
        routeBreakdown: metrics.routeBreakdown as Prisma.InputJsonValue,
      },
    });

    return loadEvalRunDetail(db, completed);
  } catch (error) {
    await db.evalRun.update({
      where: { id: run.id },
      data: {
        status: 'FAILED',
        completedAt: new Date(),
      },
    });
    if (error instanceof AppError) {
      throw error;
    }
    throw new AppError(500, 'INTERNAL_ERROR', 'The evaluation run failed');
  }
}

type EvalCaseRow = {
  id: string;
  name: string;
  question: string;
  expectedBehavior: 'ANSWER' | 'REFUSE';
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
  category: EvalCaseCategory;
  createdAt: Date;
  updatedAt: Date;
};

async function loadCasesForRun(
  db: PrismaClient,
  caseIds: string[] | undefined,
): Promise<EvalCaseRow[]> {
  if (!caseIds) {
    return db.evalCase.findMany({
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }
  if (caseIds.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'caseIds must include at least one case');
  }

  const uniqueIds = [...new Set(caseIds)];
  const rows = await db.evalCase.findMany({
    where: { id: { in: uniqueIds } },
  });
  if (rows.length !== uniqueIds.length) {
    throw new AppError(404, 'NOT_FOUND', 'One or more eval cases were not found');
  }

  const byId = new Map(rows.map((row) => [row.id, row]));
  return uniqueIds.map((id) => {
    const row = byId.get(id);
    if (!row) {
      throw new AppError(404, 'NOT_FOUND', 'One or more eval cases were not found');
    }
    return row;
  });
}

async function evaluateCase(
  db: PrismaClient,
  ai: AiRuntime,
  runId: string,
  evalCase: EvalCaseRow,
  promptVersion: string,
  liveGemini: boolean,
  routeMode: RouteMode,
): Promise<AggregateCase> {
  const started = Date.now();
  const fixture = goldenCaseById(evalCase.id)?.kbFixture;
  let fixtureDocumentId: string | null = null;

  try {
    if (fixture) {
      const created = await createKbDocument(db, ai, {
        title: fixture.title,
        content: fixture.content,
        sourceType: 'MANUAL',
      });
      fixtureDocumentId = created.id;
    }

    const generated = await withEvalRetry(liveGemini, () =>
      generateGroundedReply(db, ai, {
        subject: evalCase.name,
        latestCustomerMessage: evalCase.question,
        promptVersion,
        messages: [{ role: 'CUSTOMER', body: evalCase.question }],
        learningEnabled: liveGemini ? undefined : false,
        forceTier: forceTierFromMode(routeMode),
      }),
    );

    const shouldRefuse = didRefuse(generated.grounded);
    const citedChunks = citedChunksFrom(generated.grounded.citations, generated.retrieved);

    let groundednessScore: number | null = null;
    let relevanceScore: number | null = null;
    let judgeReasoning: string | null = null;
    let judgeInputTokens = 0;
    let judgeOutputTokens = 0;

    const judged = await withEvalRetry(liveGemini, () =>
      judgeEvalCase(ai, {
        question: evalCase.question,
        expectedBehavior: evalCase.expectedBehavior,
        expectedDocTitle: evalCase.expectedDocTitle,
        expectedKeyPoints: evalCase.expectedKeyPoints,
        draftReply: generated.grounded.draftReply,
        shouldRefuse,
        citations: generated.grounded.citations,
        retrieved: generated.retrieved,
      }),
    );
    groundednessScore = judged.groundednessScore;
    relevanceScore = judged.relevanceScore;
    judgeReasoning = judged.judgeReasoning;
    judgeInputTokens = judged.promptTokens;
    judgeOutputTokens = judged.completionTokens;

    const scored = scoreEvalCase({
      expectedBehavior: evalCase.expectedBehavior,
      expectedDocTitle: evalCase.expectedDocTitle,
      expectedKeyPoints: evalCase.expectedKeyPoints,
      category: evalCase.category,
      draftReply: generated.grounded.draftReply,
      shouldRefuse,
      citations: generated.grounded.citations,
      retrieved: generated.retrieved,
      citedChunks,
      groundednessScore,
      relevanceScore,
    });

    const latencyMs = Math.max(generated.latencyMs, Date.now() - started);
    const inputTokens = generated.promptTokens + judgeInputTokens;
    const outputTokens = generated.completionTokens + judgeOutputTokens;
    const estimatedCostUsd = estimateEvalCostUsd({
      chatInputTokens: inputTokens,
      chatOutputTokens: outputTokens,
      embeddingTokens: generated.embeddingTokens,
      chatModel: generated.model,
    });

    await db.evalCaseResult.create({
      data: {
        runId,
        caseId: evalCase.id,
        caseName: evalCase.name,
        question: evalCase.question,
        expectedBehavior: evalCase.expectedBehavior,
        expectedDocTitle: evalCase.expectedDocTitle,
        expectedKeyPoints: evalCase.expectedKeyPoints,
        category: evalCase.category,
        draftReply: generated.grounded.draftReply,
        shouldRefuse,
        confidence: generated.grounded.confidence,
        citations: generated.grounded.citations as Prisma.InputJsonValue,
        groundednessScore,
        relevanceScore,
        citationCorrect: scored.metrics.citationCorrect,
        refusalCorrect: scored.metrics.refusalCorrect,
        retrievalRecall: scored.metrics.retrievalRecall,
        keyPointCoverage: scored.metrics.keyPointCoverage,
        judgeReasoning:
          scored.outcome === 'FAILED'
            ? [judgeReasoning, ...scored.reasons].filter(Boolean).join(' ')
            : judgeReasoning,
        outcome: scored.outcome,
        passed: scored.passed,
        latencyMs,
        inputTokens,
        outputTokens,
        estimatedCostUsd,
        error: null,
        errorKind: null,
        routeTier: generated.route?.servedTier ?? null,
        routeModel: generated.route?.model ?? generated.model,
        routeFallback: generated.route?.fallback ?? false,
        routeReasons: generated.route?.reasons ?? [],
      },
    });

    return {
      outcome: scored.outcome,
      category: evalCase.category,
      retrievalRecall: scored.metrics.retrievalRecall,
      citationCorrect: scored.metrics.citationCorrect,
      keyPointCoverage: scored.metrics.keyPointCoverage,
      refusalCorrect: scored.metrics.refusalCorrect,
      groundednessScore,
      relevanceScore,
      latencyMs,
      inputTokens,
      outputTokens,
      estimatedCostUsd,
      routeTier: generated.route?.servedTier ?? null,
      routeFallback: generated.route?.fallback ?? false,
    };
  } catch (error) {
    const latencyMs = Math.max(1, Date.now() - started);
    const classified = classifyEvalError(error);
    await db.evalCaseResult.create({
      data: {
        runId,
        caseId: evalCase.id,
        caseName: evalCase.name,
        question: evalCase.question,
        expectedBehavior: evalCase.expectedBehavior,
        expectedDocTitle: evalCase.expectedDocTitle,
        expectedKeyPoints: evalCase.expectedKeyPoints,
        category: evalCase.category,
        draftReply: '',
        shouldRefuse: false,
        confidence: 0,
        citations: [] as Prisma.InputJsonValue,
        groundednessScore: null,
        relevanceScore: null,
        citationCorrect: false,
        refusalCorrect: false,
        retrievalRecall: null,
        keyPointCoverage: null,
        judgeReasoning: null,
        outcome: 'ERRORED',
        passed: false,
        latencyMs,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        error: classified.message,
        errorKind: classified.kind,
        routeTier: null,
        routeModel: null,
        routeFallback: false,
        routeReasons: [],
      },
    });

    return {
      outcome: 'ERRORED',
      category: evalCase.category,
      retrievalRecall: null,
      citationCorrect: false,
      keyPointCoverage: null,
      refusalCorrect: false,
      groundednessScore: null,
      relevanceScore: null,
      latencyMs,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      routeTier: null,
      routeFallback: false,
    };
  } finally {
    if (fixtureDocumentId) {
      await deleteKbDocument(db, fixtureDocumentId).catch(() => undefined);
    }
  }
}

function citedChunksFrom(
  citations: Array<{ chunkId: string; documentTitle: string; excerpt: string }>,
  retrieved: RetrievedChunk[],
): CitedChunk[] {
  const byId = new Map(retrieved.map((chunk) => [chunk.id, chunk]));
  return citations.flatMap((citation) => {
    const chunk = byId.get(citation.chunkId);
    if (!chunk) {
      return [];
    }
    return [
      {
        chunkId: chunk.id,
        documentTitle: chunk.documentTitle,
        excerpt: citation.excerpt,
        content: chunk.content,
      },
    ];
  });
}

async function withEvalRetry<T>(liveGemini: boolean, work: () => Promise<T>): Promise<T> {
  const attempts = liveGemini ? LIVE_EVAL_RETRY_ATTEMPTS : 1;
  let lastError: unknown;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await work();
    } catch (error) {
      lastError = error;
      if (!liveGemini || !isRetryableEvalError(error) || attempt === attempts - 1) {
        throw error;
      }
      await delay(1_000 * 2 ** attempt);
    }
  }

  throw lastError;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function chatModelLabel(ai: AiRuntime, routeMode: RouteMode): string {
  if (routeMode === 'FAST') {
    return ai.fastModel;
  }
  if (routeMode === 'STRONG') {
    return ai.strongModel;
  }
  return `router(${ai.fastModel}|${ai.strongModel})`;
}

async function loadEvalRunDetail(
  db: PrismaClient,
  run: Parameters<typeof serializeEvalRunDetail>[0],
): Promise<EvalRunDetail> {
  const results = await db.evalCaseResult.findMany({
    where: { runId: run.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  return serializeEvalRunDetail(run, results);
}
