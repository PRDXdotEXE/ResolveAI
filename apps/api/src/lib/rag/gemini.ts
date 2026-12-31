import { AppError } from '../errors.js';
import { isAbortError } from './timeout.js';
import type { EmbeddingProvider, LlmGenerationResult, LlmProvider } from './types.js';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const EMBEDDING_DIMS = 768;
const MAX_RETRIES = 2;

export const DEFAULT_GEMINI_CHAT_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001';

export type GeminiClientOptions = {
  apiKey: string;
  chatModel?: string;
  embeddingModel?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

export function createGeminiProviders(options: GeminiClientOptions): {
  llm: LlmProvider;
  embeddings: EmbeddingProvider;
} {
  const chatModel =
    options.chatModel ?? process.env.GEMINI_CHAT_MODEL ?? DEFAULT_GEMINI_CHAT_MODEL;
  const embeddingModel =
    options.embeddingModel ??
    process.env.GEMINI_EMBEDDING_MODEL ??
    DEFAULT_GEMINI_EMBEDDING_MODEL;
  const timeoutMs = options.timeoutMs ?? readTimeout();
  const fetchImpl = options.fetchImpl ?? fetch;

  return {
    llm: {
      async generateDraft(prompt, signal, generateOptions) {
        const started = Date.now();
        const model = sanitizeModelId(generateOptions?.model ?? chatModel);
        const payload = await geminiRequest({
          apiKey: options.apiKey,
          fetchImpl,
          timeoutMs,
          signal,
          path: `/models/${model}:generateContent`,
          body: {
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              responseMimeType: 'application/json',
            },
          },
        });

        const text = extractCandidateText(payload);
        return {
          raw: text,
          latencyMs: Math.max(1, Date.now() - started),
          tokenCost: readTokenCost(payload),
          promptTokens: readUsage(payload, 'promptTokenCount'),
          completionTokens: readUsage(payload, 'candidatesTokenCount'),
          model,
        } satisfies LlmGenerationResult;
      },
    },
    embeddings: {
      async embed(texts, signal) {
        if (texts.length === 0) {
          return [];
        }

        const payload = await geminiRequest({
          apiKey: options.apiKey,
          fetchImpl,
          timeoutMs,
          signal,
          path: `/models/${embeddingModel}:batchEmbedContents`,
          body: {
            requests: texts.map((text) => ({
              model: `models/${embeddingModel}`,
              content: { parts: [{ text }] },
              outputDimensionality: EMBEDDING_DIMS,
            })),
          },
        });

        const embeddings = readBatchEmbeddings(payload);
        if (embeddings.length !== texts.length) {
          throw new AppError(
            502,
            'AI_INVALID_RESPONSE',
            'Embedding provider returned an unexpected result count',
          );
        }
        return embeddings;
      },
    },
  };
}

async function geminiRequest(input: {
  apiKey: string;
  fetchImpl: typeof fetch;
  timeoutMs: number;
  signal?: AbortSignal;
  path: string;
  body: unknown;
}): Promise<unknown> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs);
    const onAbort = () => controller.abort();
    input.signal?.addEventListener('abort', onAbort);

    try {
      const response = await input.fetchImpl(
        `${GEMINI_BASE_URL}${input.path}?key=${encodeURIComponent(input.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input.body),
          signal: controller.signal,
        },
      );

      if (response.ok) {
        return (await response.json()) as unknown;
      }

      if (isTransientStatus(response.status) && attempt < MAX_RETRIES) {
        await delay(retryDelayMs(response, attempt));
        continue;
      }

      throw new AppError(
        502,
        'AI_PROVIDER_ERROR',
        `Gemini request failed with status ${response.status}`,
      );
    } catch (error) {
      lastError = error;
      if (isAbortError(error) || input.signal?.aborted || controller.signal.aborted) {
        throw error;
      }
      if (attempt < MAX_RETRIES) {
        await delay(150 * 2 ** attempt);
        continue;
      }
      throw error;
    } finally {
      clearTimeout(timer);
      input.signal?.removeEventListener('abort', onAbort);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new AppError(502, 'AI_PROVIDER_ERROR', 'Gemini request failed');
}

function extractCandidateText(payload: unknown): string {
  const text = (
    payload as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    }
  ).candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'Gemini returned an empty draft response',
    );
  }
  return text;
}

function readBatchEmbeddings(payload: unknown): number[][] {
  const embeddings = (payload as { embeddings?: Array<{ values?: number[] }> })
    .embeddings;
  if (!Array.isArray(embeddings)) {
    throw new AppError(502, 'AI_INVALID_RESPONSE', 'Gemini returned no embeddings');
  }

  return embeddings.map((embedding) => {
    const values = embedding.values;
    if (!Array.isArray(values) || values.length !== EMBEDDING_DIMS) {
      throw new AppError(
        502,
        'AI_INVALID_RESPONSE',
        'Gemini embedding dimensions were not 768',
      );
    }
    return values;
  });
}

function readUsage(
  payload: unknown,
  key: 'promptTokenCount' | 'candidatesTokenCount',
): number | null {
  const value = (payload as { usageMetadata?: Record<string, unknown> })
    .usageMetadata?.[key];
  return typeof value === 'number' ? value : null;
}

function readTokenCost(payload: unknown): number | null {
  const prompt = readUsage(payload, 'promptTokenCount') ?? 0;
  const completion = readUsage(payload, 'candidatesTokenCount') ?? 0;
  if (prompt === 0 && completion === 0) {
    return null;
  }
  return prompt + completion;
}

function isTransientStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function readTimeout(): number {
  const parsed = Number(process.env.AI_TIMEOUT_MS ?? 15_000);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 15_000;
}

function retryDelayMs(response: Response, attempt: number): number {
  const retryAfter = response.headers.get('retry-after');
  const retryAfterSeconds = retryAfter ? Number(retryAfter) : Number.NaN;
  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    return Math.min(retryAfterSeconds * 1000, 8_000);
  }
  return 1_000 * 2 ** attempt;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function sanitizeModelId(model: string): string {
  const trimmed = model.trim();
  if (!/^[A-Za-z0-9._-]+$/.test(trimmed)) {
    throw new AppError(500, 'AI_PROVIDER_ERROR', 'Gemini model id is invalid');
  }
  return trimmed;
}
