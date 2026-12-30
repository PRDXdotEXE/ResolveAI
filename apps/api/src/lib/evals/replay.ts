import {
  REPLAY_BASELINE_PROMPT_VERSION,
  REPLAY_CASE_CAP,
  REPLAY_LEARNING_PROMPT_VERSION,
  type CreateReplayRunRequest,
  type ReplayRunDetail,
  type ReplayRunSummary,
} from '@resolveai/shared';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { AuthedUser } from '../conversations.js';
import { AppError } from '../errors.js';
import { stripCitationIds } from '../rag/citationText.js';
import { generateGroundedReply } from '../rag/generate.js';
import type { AiRuntime } from '../rag/types.js';
import { mapWithConcurrency } from './concurrency.js';
import { estimateEvalCostUsd } from './cost.js';
import { judgeEvalCase } from './judge.js';
import { didRefuse, isCitationCorrect } from './score.js';
import { judgeReplaySimilarity } from './replayJudge.js';
import {
  aggregateReplayResults,
  changeRatioAgainstHuman,
  didLearningImprove,
  isOfflineDemoRuntime,
} from './replayMetrics.js';

const REPLAY_CONCURRENCY = 2;

type EligibleExample = {
  id: string;
  conversationId: string;
  customerMessage: string;
  sentReply: string;
  outcome: 'APPROVED' | 'EDITED';
};

type ArmResult = {
  draft: string;
  changeRatio: number;
  grounded: boolean;
  groundedness: number | null;
  citationCorrect: boolean;
  similarity: number | null;
  latencyMs: number;
  tokens: number;
  costUsd: number;
  learnedFromIds: string[];
  error: string | null;
};

export async function listReplayRuns(db: PrismaClient): Promise<ReplayRunSummary[]> {
  const rows = await db.evalRun.findMany({
    where: { kind: 'REPLAY' },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  return rows.map(serializeReplayRunSummary);
}

export async function getReplayRun(
  db: PrismaClient,
  runId: string | undefined,
): Promise<ReplayRunDetail> {
  if (!runId) {
    throw new AppError(404, 'NOT_FOUND', 'Replay run not found');
  }

  const run = await db.evalRun.findUnique({ where: { id: runId } });
  if (!run || run.kind !== 'REPLAY') {
    throw new AppError(404, 'NOT_FOUND', 'Replay run not found');
  }

  return loadReplayRunDetail(db, run);
}

export async function executeReplayRun(
  db: PrismaClient,
  ai: AiRuntime,
  user: AuthedUser,
  input: CreateReplayRunRequest,
): Promise<ReplayRunDetail> {
  const limit = Math.min(input.limit ?? REPLAY_CASE_CAP, REPLAY_CASE_CAP);
  const examples = await loadEligibleExamples(db, limit);
  if (examples.length === 0) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'No approved or edited reply examples are available to replay',
    );
  }

  const run = await db.evalRun.create({
    data: {
      kind: 'REPLAY',
      promptVersion: REPLAY_LEARNING_PROMPT_VERSION,
      chatModel: ai.chatModel,
      embeddingModel: ai.embeddingModel,
      status: 'RUNNING',
      totalCases: examples.length,
      offlineDemo: isOfflineDemoRuntime(ai),
      createdById: user.id,
    },
  });

  try {
    const results = await mapWithConcurrency(examples, REPLAY_CONCURRENCY, (example) =>
      replayExample(db, ai, run.id, example),
    );
    const aggregates = aggregateReplayResults(results);
    const completed = await db.evalRun.update({
      where: { id: run.id },
      data: {
        status: 'COMPLETED',
        totalCases: results.length,
        passedCases: results.filter((result) => result.improved).length,
        ...aggregates,
        completedAt: new Date(),
      },
    });
    return loadReplayRunDetail(db, completed);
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
    throw new AppError(500, 'INTERNAL_ERROR', 'The replay evaluation failed');
  }
}

async function loadEligibleExamples(
  db: PrismaClient,
  limit: number,
): Promise<EligibleExample[]> {
  const rows = await db.replyExample.findMany({
    where: {
      active: true,
      sentReply: { not: null },
      outcome: { in: ['APPROVED', 'EDITED'] },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit,
  });

  return rows.flatMap((row) => {
    if (!row.sentReply || (row.outcome !== 'APPROVED' && row.outcome !== 'EDITED')) {
      return [];
    }
    return [
      {
        id: row.id,
        conversationId: row.conversationId,
        customerMessage: row.customerMessage,
        sentReply: row.sentReply,
        outcome: row.outcome,
      },
    ];
  });
}

async function replayExample(
  db: PrismaClient,
  ai: AiRuntime,
  runId: string,
  example: EligibleExample,
) {
  const baseline = await scoreArm(db, ai, example, {
    learningEnabled: false,
    promptVersion: REPLAY_BASELINE_PROMPT_VERSION,
  });
  const learning = await scoreArm(db, ai, example, {
    learningEnabled: true,
    promptVersion: REPLAY_LEARNING_PROMPT_VERSION,
    conversationId: example.conversationId,
    excludeExampleIds: [example.id],
  });

  const error = baseline.error ?? learning.error;
  const created = await db.replayCaseResult.create({
    data: {
      runId,
      exampleId: example.id,
      conversationId: example.conversationId,
      question: example.customerMessage,
      humanReply: example.sentReply,
      outcome: example.outcome,
      baselineDraft: baseline.draft,
      learningDraft: learning.draft,
      baselineChangeRatio: baseline.changeRatio,
      learningChangeRatio: learning.changeRatio,
      improved: didLearningImprove(baseline.changeRatio, learning.changeRatio),
      baselineGrounded: baseline.grounded,
      learningGrounded: learning.grounded,
      baselineGroundedness: baseline.groundedness,
      learningGroundedness: learning.groundedness,
      baselineCitationCorrect: baseline.citationCorrect,
      learningCitationCorrect: learning.citationCorrect,
      baselineSimilarity: baseline.similarity,
      learningSimilarity: learning.similarity,
      baselineLatencyMs: baseline.latencyMs,
      learningLatencyMs: learning.latencyMs,
      baselineTokens: baseline.tokens,
      learningTokens: learning.tokens,
      baselineCostUsd: baseline.costUsd,
      learningCostUsd: learning.costUsd,
      learnedFromIds: learning.learnedFromIds,
      error,
    },
  });

  return created;
}

async function scoreArm(
  db: PrismaClient,
  ai: AiRuntime,
  example: EligibleExample,
  options: {
    learningEnabled: boolean;
    promptVersion: string;
    conversationId?: string;
    excludeExampleIds?: string[];
  },
): Promise<ArmResult> {
  const started = Date.now();
  try {
    const generated = await generateGroundedReply(db, ai, {
      subject: 'Learning replay',
      latestCustomerMessage: example.customerMessage,
      messages: [{ role: 'CUSTOMER', body: example.customerMessage }],
      promptVersion: options.promptVersion,
      conversationId: options.conversationId,
      learningEnabled: options.learningEnabled,
      excludeExampleIds: options.excludeExampleIds,
    });

    const shouldRefuse = didRefuse(generated.grounded);
    const citationCorrect = isCitationCorrect({
      expectedBehavior: 'ANSWER',
      expectedDocTitle: null,
      citations: generated.grounded.citations,
    });

    let groundedness: number | null = null;
    let similarity: number | null = null;
    let judgeTokens = 0;
    let judgeError: string | null = null;

    try {
      const judged = await judgeEvalCase(ai, {
        question: example.customerMessage,
        expectedBehavior: 'ANSWER',
        expectedDocTitle: null,
        expectedKeyPoints: [],
        draftReply: generated.grounded.draftReply,
        shouldRefuse,
        citations: generated.grounded.citations,
        retrieved: generated.retrieved,
      });
      groundedness = judged.groundednessScore;
      judgeTokens += judged.promptTokens + judged.completionTokens;
    } catch (error) {
      judgeError = errorMessage(error, 'The evaluation judge failed');
    }

    try {
      const judged = await judgeReplaySimilarity(ai, {
        question: example.customerMessage,
        draft: generated.grounded.draftReply,
        humanReply: example.sentReply,
      });
      similarity = judged.similarityScore;
      judgeTokens += judged.promptTokens + judged.completionTokens;
    } catch (error) {
      judgeError = judgeError ?? errorMessage(error, 'The similarity judge failed');
    }

    const tokens =
      generated.promptTokens + generated.completionTokens + generated.embeddingTokens + judgeTokens;
    const costUsd = estimateEvalCostUsd({
      chatInputTokens: generated.promptTokens + judgeTokens,
      chatOutputTokens: generated.completionTokens,
      embeddingTokens: generated.embeddingTokens,
    });

    const customerFacingDraft =
      stripCitationIds(
        generated.grounded.draftReply,
        generated.grounded.citations,
      ) || generated.grounded.draftReply;

    return {
      draft: customerFacingDraft,
      changeRatio: changeRatioAgainstHuman(customerFacingDraft, example.sentReply),
      grounded: generated.grounded.grounded && !shouldRefuse,
      groundedness,
      citationCorrect,
      similarity,
      latencyMs: Math.max(generated.latencyMs, Date.now() - started),
      tokens,
      costUsd,
      learnedFromIds: generated.learnedExamples.map((item) => item.id),
      error: judgeError,
    };
  } catch (error) {
    return {
      draft: '',
      changeRatio: 1,
      grounded: false,
      groundedness: null,
      citationCorrect: false,
      similarity: null,
      latencyMs: Math.max(1, Date.now() - started),
      tokens: 0,
      costUsd: 0,
      learnedFromIds: [],
      error: errorMessage(error, 'The replay case failed'),
    };
  }
}

async function loadReplayRunDetail(
  db: PrismaClient,
  run: ReplayRunRecord,
): Promise<ReplayRunDetail> {
  const results = await db.replayCaseResult.findMany({
    where: { runId: run.id },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  return {
    ...serializeReplayRunSummary(run),
    results: results.map((result) => ({
      id: result.id,
      runId: result.runId,
      exampleId: result.exampleId,
      conversationId: result.conversationId,
      question: result.question,
      humanReply: result.humanReply,
      outcome: result.outcome === 'APPROVED' ? 'APPROVED' : 'EDITED',
      baselineDraft: result.baselineDraft,
      learningDraft: result.learningDraft,
      baselineChangeRatio: result.baselineChangeRatio,
      learningChangeRatio: result.learningChangeRatio,
      improved: result.improved,
      baselineGrounded: result.baselineGrounded,
      learningGrounded: result.learningGrounded,
      baselineGroundedness: result.baselineGroundedness,
      learningGroundedness: result.learningGroundedness,
      baselineCitationCorrect: result.baselineCitationCorrect,
      learningCitationCorrect: result.learningCitationCorrect,
      baselineSimilarity: result.baselineSimilarity,
      learningSimilarity: result.learningSimilarity,
      baselineLatencyMs: result.baselineLatencyMs,
      learningLatencyMs: result.learningLatencyMs,
      baselineTokens: result.baselineTokens,
      learningTokens: result.learningTokens,
      baselineCostUsd: result.baselineCostUsd,
      learningCostUsd: result.learningCostUsd,
      learnedFromIds: result.learnedFromIds,
      error: result.error,
    })),
  };
}

type ReplayRunRecord = {
  id: string;
  kind: 'GOLDEN' | 'REPLAY';
  promptVersion: string;
  chatModel: string;
  embeddingModel: string;
  status: 'RUNNING' | 'COMPLETED' | 'FAILED';
  totalCases: number;
  offlineDemo: boolean;
  meanBaselineChange: number | null;
  meanLearningChange: number | null;
  medianBaselineChange: number | null;
  medianLearningChange: number | null;
  improvedShare: number | null;
  editReductionPct: number | null;
  baselineGroundedness: number | null;
  learningGroundedness: number | null;
  groundednessDelta: number | null;
  groundingRegressed: boolean | null;
  baselineCitationAccuracy: number | null;
  learningCitationAccuracy: number | null;
  latencyDeltaMs: number | null;
  tokenDelta: number | null;
  costDeltaUsd: number | null;
  estimatedCostUsd: number;
  createdById: string;
  createdAt: Date;
  completedAt: Date | null;
};

export function serializeReplayRunSummary(run: ReplayRunRecord): ReplayRunSummary {
  return {
    id: run.id,
    kind: 'REPLAY',
    promptVersion: run.promptVersion,
    baselinePromptVersion: REPLAY_BASELINE_PROMPT_VERSION,
    chatModel: run.chatModel,
    embeddingModel: run.embeddingModel,
    status: run.status,
    totalCases: run.totalCases,
    offlineDemo: run.offlineDemo,
    meanBaselineChange: run.meanBaselineChange,
    meanLearningChange: run.meanLearningChange,
    medianBaselineChange: run.medianBaselineChange,
    medianLearningChange: run.medianLearningChange,
    improvedShare: run.improvedShare,
    editReductionPct: run.editReductionPct,
    baselineGroundedness: run.baselineGroundedness,
    learningGroundedness: run.learningGroundedness,
    groundednessDelta: run.groundednessDelta,
    groundingRegressed: run.groundingRegressed,
    baselineCitationAccuracy: run.baselineCitationAccuracy,
    learningCitationAccuracy: run.learningCitationAccuracy,
    latencyDeltaMs: run.latencyDeltaMs,
    tokenDelta: run.tokenDelta,
    costDeltaUsd: run.costDeltaUsd,
    estimatedCostUsd: run.estimatedCostUsd,
    createdById: run.createdById,
    createdAt: run.createdAt.toISOString(),
    completedAt: run.completedAt ? run.completedAt.toISOString() : null,
  };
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
