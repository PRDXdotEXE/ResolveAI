import type {
  CreateEvalCaseRequest,
  CreateEvalRunRequest,
  EvalCase,
  EvalRunDetail,
  EvalRunSummary,
} from '@resolveai/shared';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import type { AuthedUser } from './conversations.js';
import { AppError } from './errors.js';
import { average, mapWithConcurrency, percentile } from './evals/concurrency.js';
import { estimateEvalCostUsd } from './evals/cost.js';
import { judgeEvalCase } from './evals/judge.js';
import {
  didCasePass,
  didRefuse,
  isCitationCorrect,
  isRefusalCorrect,
} from './evals/score.js';
import { generateGroundedReply } from './rag/generate.js';
import type { AiRuntime } from './rag/types.js';
import {
  serializeEvalCase,
  serializeEvalRunDetail,
  serializeEvalRunSummary,
} from './serialize.js';

const EVAL_CONCURRENCY = 3;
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

  const run = await db.evalRun.create({
    data: {
      kind: 'GOLDEN',
      promptVersion: input.promptVersion ?? DEFAULT_PROMPT_VERSION,
      chatModel: ai.chatModel,
      embeddingModel: ai.embeddingModel,
      status: 'RUNNING',
      totalCases: cases.length,
      createdById: user.id,
    },
  });

  try {
    const results = await mapWithConcurrency(cases, EVAL_CONCURRENCY, (evalCase) =>
      evaluateCase(db, ai, run.id, evalCase, run.promptVersion),
    );

    const completed = await db.evalRun.update({
      where: { id: run.id },
      data: aggregateRunMetrics(results),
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
  createdAt: Date;
  updatedAt: Date;
};

type CaseOutcome = {
  passed: boolean;
  groundednessScore: number | null;
  relevanceScore: number | null;
  citationCorrect: boolean;
  refusalCorrect: boolean;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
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
): Promise<CaseOutcome> {
  const started = Date.now();

  try {
    const generated = await generateGroundedReply(db, ai, {
      subject: evalCase.name,
      latestCustomerMessage: evalCase.question,
      promptVersion,
      messages: [{ role: 'CUSTOMER', body: evalCase.question }],
    });

    const shouldRefuse = didRefuse(generated.grounded);
    const refusalCorrect = isRefusalCorrect(evalCase.expectedBehavior, shouldRefuse);
    const citationCorrect = isCitationCorrect({
      expectedBehavior: evalCase.expectedBehavior,
      expectedDocTitle: evalCase.expectedDocTitle,
      citations: generated.grounded.citations,
    });

    let groundednessScore: number | null = null;
    let relevanceScore: number | null = null;
    let judgeReasoning: string | null = null;
    let judgeInputTokens = 0;
    let judgeOutputTokens = 0;
    let judgeError: string | null = null;

    try {
      const judged = await judgeEvalCase(ai, {
        question: evalCase.question,
        expectedBehavior: evalCase.expectedBehavior,
        expectedDocTitle: evalCase.expectedDocTitle,
        expectedKeyPoints: evalCase.expectedKeyPoints,
        draftReply: generated.grounded.draftReply,
        shouldRefuse,
        citations: generated.grounded.citations,
        retrieved: generated.retrieved,
      });
      groundednessScore = judged.groundednessScore;
      relevanceScore = judged.relevanceScore;
      judgeReasoning = judged.judgeReasoning;
      judgeInputTokens = judged.promptTokens;
      judgeOutputTokens = judged.completionTokens;
    } catch (error) {
      judgeError = errorMessage(error, 'The evaluation judge failed');
    }

    const latencyMs = Math.max(generated.latencyMs, Date.now() - started);
    const inputTokens = generated.promptTokens + judgeInputTokens;
    const outputTokens = generated.completionTokens + judgeOutputTokens;
    const estimatedCostUsd = estimateEvalCostUsd({
      chatInputTokens: inputTokens,
      chatOutputTokens: outputTokens,
      embeddingTokens: generated.embeddingTokens,
    });
    const error = judgeError;
    const passed = didCasePass({
      expectedBehavior: evalCase.expectedBehavior,
      refusalCorrect,
      citationCorrect,
      groundednessScore,
      relevanceScore,
      error,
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
        draftReply: generated.grounded.draftReply,
        shouldRefuse,
        confidence: generated.grounded.confidence,
        citations: generated.grounded.citations as Prisma.InputJsonValue,
        groundednessScore,
        relevanceScore,
        citationCorrect,
        refusalCorrect,
        judgeReasoning,
        passed,
        latencyMs,
        inputTokens,
        outputTokens,
        estimatedCostUsd,
        error,
      },
    });

    return {
      passed,
      groundednessScore,
      relevanceScore,
      citationCorrect,
      refusalCorrect,
      latencyMs,
      inputTokens,
      outputTokens,
      estimatedCostUsd,
    };
  } catch (error) {
    const latencyMs = Math.max(1, Date.now() - started);
    const message = errorMessage(error, 'The eval case failed');
    await db.evalCaseResult.create({
      data: {
        runId,
        caseId: evalCase.id,
        caseName: evalCase.name,
        question: evalCase.question,
        expectedBehavior: evalCase.expectedBehavior,
        expectedDocTitle: evalCase.expectedDocTitle,
        expectedKeyPoints: evalCase.expectedKeyPoints,
        draftReply: '',
        shouldRefuse: false,
        confidence: 0,
        citations: [] as Prisma.InputJsonValue,
        groundednessScore: null,
        relevanceScore: null,
        citationCorrect: false,
        refusalCorrect: false,
        judgeReasoning: null,
        passed: false,
        latencyMs,
        inputTokens: 0,
        outputTokens: 0,
        estimatedCostUsd: 0,
        error: message,
      },
    });

    return {
      passed: false,
      groundednessScore: null,
      relevanceScore: null,
      citationCorrect: false,
      refusalCorrect: false,
      latencyMs,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
    };
  }
}

function aggregateRunMetrics(results: CaseOutcome[]) {
  const groundedness = results
    .map((result) => result.groundednessScore)
    .filter((score): score is number => score !== null);
  const relevance = results
    .map((result) => result.relevanceScore)
    .filter((score): score is number => score !== null);
  const latencies = results.map((result) => result.latencyMs);

  return {
    status: 'COMPLETED' as const,
    totalCases: results.length,
    passedCases: results.filter((result) => result.passed).length,
    avgGroundedness: average(groundedness),
    avgRelevance: average(relevance),
    citationAccuracy: average(
      results.map((result) => (result.citationCorrect ? 1 : 0)),
    ),
    refusalAccuracy: average(results.map((result) => (result.refusalCorrect ? 1 : 0))),
    avgLatencyMs: average(latencies),
    p95LatencyMs: percentile(latencies, 95),
    totalInputTokens: results.reduce((sum, result) => sum + result.inputTokens, 0),
    totalOutputTokens: results.reduce((sum, result) => sum + result.outputTokens, 0),
    estimatedCostUsd: Number(
      results.reduce((sum, result) => sum + result.estimatedCostUsd, 0).toFixed(8),
    ),
    completedAt: new Date(),
  };
}

async function loadEvalRunDetail(
  db: PrismaClient,
  run: {
    id: string;
    promptVersion: string;
    chatModel: string;
    embeddingModel: string;
    status: 'RUNNING' | 'COMPLETED' | 'FAILED';
    totalCases: number;
    passedCases: number;
    avgGroundedness: number | null;
    avgRelevance: number | null;
    citationAccuracy: number | null;
    refusalAccuracy: number | null;
    avgLatencyMs: number | null;
    p95LatencyMs: number | null;
    totalInputTokens: number;
    totalOutputTokens: number;
    estimatedCostUsd: number;
    createdById: string;
    createdAt: Date;
    completedAt: Date | null;
  },
): Promise<EvalRunDetail> {
  const results = await db.evalCaseResult.findMany({
    where: { runId: run.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  return serializeEvalRunDetail(run, results);
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof AppError) {
    return error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallback;
}
