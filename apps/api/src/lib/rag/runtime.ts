import { AppError } from '../errors.js';
import { createFakeAiRuntime } from './fake.js';
import {
  DEFAULT_GEMINI_CHAT_MODEL,
  DEFAULT_GEMINI_EMBEDDING_MODEL,
  createGeminiProviders,
} from './gemini.js';
import { readRouteModels } from './router.js';
import { readAiTimeoutMs } from './timeout.js';
import type { AiRuntime } from './types.js';

export function readGeminiChatModel(): string {
  return process.env.GEMINI_CHAT_MODEL?.trim() || DEFAULT_GEMINI_CHAT_MODEL;
}

export function readGeminiEmbeddingModel(): string {
  return process.env.GEMINI_EMBEDDING_MODEL?.trim() || DEFAULT_GEMINI_EMBEDDING_MODEL;
}

export function createDefaultAiRuntime(): AiRuntime {
  const timeoutMs = readAiTimeoutMs();
  const routeModels = readRouteModels();
  const defaults = {
    timeoutMs,
    topK: 4,
    minSimilarity: 0.35,
    chatModel: readGeminiChatModel(),
    fastModel: routeModels.FAST,
    strongModel: routeModels.STRONG,
    embeddingModel: readGeminiEmbeddingModel(),
    draftRateLimit: { limit: 10, windowMs: 60_000 },
    kbRateLimit: { limit: 20, windowMs: 60_000 },
    evalRateLimit: { limit: 5, windowMs: 60_000 },
  };

  if (process.env.NODE_ENV === 'test') {
    return createFakeAiRuntime({
      ...defaults,
      chatModel: 'fake-gemini',
      fastModel: 'fake-gemini-fast',
      strongModel: 'fake-gemini-strong',
      embeddingModel: 'fake-embedding',
    });
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    // Local/dev and Cloud Agents run offline with the deterministic fake runtime.
    if (process.env.NODE_ENV !== 'production') {
      return createFakeAiRuntime({
        ...defaults,
        chatModel: 'fake-gemini',
        fastModel: 'fake-gemini-fast',
        strongModel: 'fake-gemini-strong',
        embeddingModel: 'fake-embedding',
      });
    }
    return {
      ...defaults,
      llm: {
        async generateDraft() {
          throw new AppError(503, 'AI_UNAVAILABLE', 'GEMINI_API_KEY is not configured');
        },
      },
      embeddings: {
        async embed() {
          throw new AppError(503, 'AI_UNAVAILABLE', 'GEMINI_API_KEY is not configured');
        },
      },
    };
  }

  const providers = createGeminiProviders({ apiKey, timeoutMs });
  return {
    ...defaults,
    ...providers,
  };
}
