import { AppError } from '../errors.js';
import { createFakeAiRuntime } from './fake.js';
import { createGeminiProviders } from './gemini.js';
import { readAiTimeoutMs } from './timeout.js';
import type { AiRuntime } from './types.js';

export function createDefaultAiRuntime(): AiRuntime {
  const timeoutMs = readAiTimeoutMs();
  const defaults = {
    timeoutMs,
    topK: 4,
    minSimilarity: 0.35,
    draftRateLimit: { limit: 10, windowMs: 60_000 },
    kbRateLimit: { limit: 20, windowMs: 60_000 },
  };

  if (process.env.NODE_ENV === 'test') {
    return createFakeAiRuntime(defaults);
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return {
      ...defaults,
      llm: {
        async generateDraft() {
          throw new AppError(
            503,
            'AI_UNAVAILABLE',
            'GEMINI_API_KEY is not configured',
          );
        },
      },
      embeddings: {
        async embed() {
          throw new AppError(
            503,
            'AI_UNAVAILABLE',
            'GEMINI_API_KEY is not configured',
          );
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
