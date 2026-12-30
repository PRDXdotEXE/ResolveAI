import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../errors.js';
import {
  groundDraftCitations,
  parseGeminiDraftOutput,
  refusalDraft,
  type GroundedDraft,
} from './citations.js';
import {
  loadFrequentLessons,
  readLearningEnabled,
  readLearningLessonLimit,
  readLearningMinSimilarity,
  readLearningTopK,
  retrieveSimilarExamples,
  type FrequentLesson,
  type RetrievedExample,
} from './learningRetrieve.js';
import {
  DEFAULT_DRAFT_PROMPT_VERSION,
  buildDraftPrompt,
  type PromptMessage,
} from './prompt.js';
import { isOfflineDemoRuntime } from '../evals/replayMetrics.js';
import { detectPromptInjection } from './injection.js';
import { redactPersonalDetails, snippet } from './redact.js';
import { retrieveChunksForQuery, type RetrievedChunk } from './retrieve.js';
import { isOutOfScopeQuestion } from './scope.js';
import { withTimeout } from './timeout.js';
import type { AiRuntime } from './types.js';

export type GroundedReplyInput = {
  subject: string;
  latestCustomerMessage: string;
  messages: PromptMessage[];
  promptVersion?: string;
  conversationId?: string;
  learningEnabled?: boolean;
  excludeExampleIds?: string[];
};

export type GroundedReplyResult = {
  grounded: GroundedDraft;
  retrieved: RetrievedChunk[];
  learnedExamples: RetrievedExample[];
  learnedLessons: FrequentLesson[];
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  embeddingTokens: number;
  model: string | null;
  shortCircuited: boolean;
};

export async function generateGroundedReply(
  db: PrismaClient,
  ai: AiRuntime,
  input: GroundedReplyInput,
): Promise<GroundedReplyResult> {
  if (isOutOfScopeQuestion(input.latestCustomerMessage)) {
    return {
      grounded: refusalDraft(
        'This question is outside ResolveAI order, shipping, refund, and billing support.',
      ),
      retrieved: [],
      learnedExamples: [],
      learnedLessons: [],
      latencyMs: 1,
      promptTokens: 0,
      completionTokens: 0,
      embeddingTokens: 0,
      model: null,
      shortCircuited: true,
    };
  }

  const customerInjection = detectPromptInjection(input.latestCustomerMessage);
  if (customerInjection.injected) {
    return {
      grounded: refusalDraft(
        customerInjection.reason ??
          'The customer message tried to override support instructions.',
      ),
      retrieved: [],
      learnedExamples: [],
      learnedLessons: [],
      latencyMs: 1,
      promptTokens: 0,
      completionTokens: 0,
      embeddingTokens: 0,
      model: null,
      shortCircuited: true,
    };
  }

  const [queryEmbedding] = await withTimeout(ai.timeoutMs, (signal) =>
    ai.embeddings.embed([input.latestCustomerMessage], signal),
  );
  if (!queryEmbedding) {
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'Embedding provider returned no query vector',
    );
  }

  const retrieved = await retrieveChunksForQuery(
    db,
    queryEmbedding,
    input.latestCustomerMessage,
    {
      topK: ai.topK,
      minSimilarity: ai.minSimilarity,
      lexicalFallback: isOfflineDemoRuntime(ai),
    },
  );

  const embeddingTokens = estimateTokens(input.latestCustomerMessage);
  const started = Date.now();

  const poisonedChunk = retrieved.find(
    (chunk) => detectPromptInjection(chunk.content).injected,
  );
  if (poisonedChunk) {
    return {
      grounded: refusalDraft(
        'A retrieved knowledge-base chunk contained instructions that tried to override support policy.',
      ),
      retrieved,
      learnedExamples: [],
      learnedLessons: [],
      latencyMs: Math.max(1, Date.now() - started),
      promptTokens: 0,
      completionTokens: 0,
      embeddingTokens,
      model: null,
      shortCircuited: true,
    };
  }

  if (retrieved.length === 0) {
    return {
      grounded: refusalDraft(
        'No knowledge-base chunks met the similarity threshold for this question.',
      ),
      retrieved,
      learnedExamples: [],
      learnedLessons: [],
      latencyMs: Math.max(1, Date.now() - started),
      promptTokens: 0,
      completionTokens: 0,
      embeddingTokens,
      model: null,
      shortCircuited: true,
    };
  }

  const learning = await loadLearningContext(db, queryEmbedding, {
    conversationId: input.conversationId,
    learningEnabled: input.learningEnabled,
    excludeExampleIds: input.excludeExampleIds,
  });
  const prompt = buildDraftPrompt({
    subject: input.subject,
    messages: input.messages,
    latestCustomerMessage: input.latestCustomerMessage,
    promptVersion: input.promptVersion ?? DEFAULT_DRAFT_PROMPT_VERSION,
    chunks: retrieved.map((chunk) => ({
      id: chunk.id,
      documentTitle: chunk.documentTitle,
      content: chunk.content,
    })),
    examples: learning.examples.map((example) => ({
      customerMessage: example.customerMessage,
      sentReply: example.sentReply,
      outcome: example.outcome,
    })),
    lessons: learning.lessons,
  });

  try {
    const generated = await withTimeout(ai.timeoutMs, (signal) =>
      ai.llm.generateDraft(prompt, signal),
    );

    let grounded: GroundedDraft;
    try {
      grounded = groundDraftCitations(parseGeminiDraftOutput(generated.raw), retrieved);
    } catch {
      grounded = refusalDraft(
        'The model returned a draft that failed structured validation.',
      );
    }

    return {
      grounded,
      retrieved,
      learnedExamples: learning.examples,
      learnedLessons: learning.lessons,
      latencyMs: generated.latencyMs,
      promptTokens: generated.promptTokens ?? estimateTokens(prompt),
      completionTokens:
        generated.completionTokens ?? estimateTokens(String(generated.raw ?? '')),
      embeddingTokens,
      model: generated.model,
      shortCircuited: false,
    };
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    const message =
      error instanceof Error && error.message
        ? error.message
        : 'Failed to generate an AI draft';
    throw new AppError(502, 'AI_PROVIDER_ERROR', message);
  }
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function learnedFromPayload(examples: RetrievedExample[]) {
  return examples.map((example) => ({
    id: example.id,
    questionSnippet: snippet(redactPersonalDetails(example.customerMessage)),
    outcome: example.outcome,
  }));
}

async function loadLearningContext(
  db: PrismaClient,
  embedding: number[],
  options: {
    conversationId?: string;
    learningEnabled?: boolean;
    excludeExampleIds?: string[];
  },
): Promise<{ examples: RetrievedExample[]; lessons: FrequentLesson[] }> {
  const enabled = options.learningEnabled ?? readLearningEnabled();
  if (!enabled) {
    return { examples: [], lessons: [] };
  }

  try {
    const [examples, lessons] = await Promise.all([
      retrieveSimilarExamples(db, embedding, {
        topK: readLearningTopK(),
        minSimilarity: readLearningMinSimilarity(),
        conversationId: options.conversationId,
        excludeExampleIds: options.excludeExampleIds,
      }),
      loadFrequentLessons(db, readLearningLessonLimit(), {
        excludeConversationId: options.conversationId,
      }),
    ]);
    return { examples, lessons };
  } catch {
    return { examples: [], lessons: [] };
  }
}
