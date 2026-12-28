import type { PrismaClient } from '../../generated/prisma/client.js';
import { AppError } from '../errors.js';
import {
  groundDraftCitations,
  parseGeminiDraftOutput,
  refusalDraft,
  type GroundedDraft,
} from './citations.js';
import { buildDraftPrompt, type PromptMessage } from './prompt.js';
import { retrieveSimilarChunks, type RetrievedChunk } from './retrieve.js';
import { withTimeout } from './timeout.js';
import type { AiRuntime } from './types.js';

export type GroundedReplyInput = {
  subject: string;
  latestCustomerMessage: string;
  messages: PromptMessage[];
  promptVersion?: string;
};

export type GroundedReplyResult = {
  grounded: GroundedDraft;
  retrieved: RetrievedChunk[];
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

  const retrieved = await retrieveSimilarChunks(db, queryEmbedding, {
    topK: ai.topK,
    minSimilarity: ai.minSimilarity,
  });

  const embeddingTokens = estimateTokens(input.latestCustomerMessage);
  const started = Date.now();

  if (retrieved.length === 0) {
    return {
      grounded: refusalDraft(
        'No knowledge-base chunks met the similarity threshold for this question.',
      ),
      retrieved,
      latencyMs: Math.max(1, Date.now() - started),
      promptTokens: 0,
      completionTokens: 0,
      embeddingTokens,
      model: null,
      shortCircuited: true,
    };
  }

  const prompt = buildDraftPrompt({
    subject: input.subject,
    messages: input.messages,
    latestCustomerMessage: input.latestCustomerMessage,
    promptVersion: input.promptVersion,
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
    throw new AppError(502, 'AI_PROVIDER_ERROR', 'Failed to generate an AI draft');
  }
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}
