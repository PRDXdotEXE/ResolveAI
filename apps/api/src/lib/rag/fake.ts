import { l2Normalize } from './similarity.js';
import type {
  AiRuntime,
  EmbeddingProvider,
  LlmGenerationResult,
  LlmProvider,
} from './types.js';

const EMBEDDING_DIMS = 768;

export type FakeAiOptions = {
  generate?: (prompt: string, signal?: AbortSignal) => Promise<unknown> | unknown;
  embed?: (text: string) => number[];
  timeoutMs?: number;
  topK?: number;
  minSimilarity?: number;
  draftRateLimit?: { limit: number; windowMs: number };
  kbRateLimit?: { limit: number; windowMs: number };
  evalRateLimit?: { limit: number; windowMs: number };
  chatModel?: string;
  embeddingModel?: string;
};

export function createFakeAiRuntime(options: FakeAiOptions = {}): AiRuntime {
  return {
    llm: createFakeLlmProvider(options.generate),
    embeddings: createFakeEmbeddingProvider(options.embed),
    timeoutMs: options.timeoutMs ?? 15_000,
    topK: options.topK ?? 4,
    minSimilarity: options.minSimilarity ?? 0.35,
    chatModel: options.chatModel ?? 'fake-gemini',
    embeddingModel: options.embeddingModel ?? 'fake-embedding',
    draftRateLimit: options.draftRateLimit ?? { limit: 30, windowMs: 60_000 },
    kbRateLimit: options.kbRateLimit ?? { limit: 30, windowMs: 60_000 },
    evalRateLimit: options.evalRateLimit ?? { limit: 30, windowMs: 60_000 },
  };
}

export function createFakeEmbeddingProvider(
  embed: (text: string) => number[] = hashEmbed,
): EmbeddingProvider {
  return {
    async embed(texts) {
      return texts.map((text) => embed(text));
    },
  };
}

export function createFakeLlmProvider(
  generate?: FakeAiOptions['generate'],
): LlmProvider {
  return {
    async generateDraft(prompt, signal) {
      throwIfAborted(signal);
      const started = Date.now();
      const raw = generate ? await generate(prompt, signal) : defaultGenerate(prompt);
      throwIfAborted(signal);
      return {
        raw,
        latencyMs: Math.max(1, Date.now() - started),
        tokenCost: 0,
        promptTokens: prompt.length,
        completionTokens: 32,
        model: 'fake-gemini',
      } satisfies LlmGenerationResult;
    },
  };
}

export function hashEmbed(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMS).fill(0);
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  for (const token of tokens) {
    addFeature(vector, stem(token), 1);
    if (token.length >= 3) {
      for (let index = 0; index <= token.length - 3; index += 1) {
        addFeature(vector, token.slice(index, index + 3), 0.35);
      }
    }
  }
  return l2Normalize(vector);
}

function addFeature(vector: number[], feature: string, weight: number): void {
  const hash = fnv1a(feature);
  const index = hash % EMBEDDING_DIMS;
  const second = (hash >>> 8) % EMBEDDING_DIMS;
  vector[index] = (vector[index] ?? 0) + weight;
  vector[second] = (vector[second] ?? 0) + weight * 0.5;
}

function stem(token: string): string {
  return token.replace(/(ing|ed|es|s)$/u, '');
}

function defaultGenerate(prompt: string): unknown {
  if (prompt.includes('EVAL_JUDGE')) {
    const expectedRefuse = /Expected behavior:\s*REFUSE/i.test(prompt);
    const actualRefuse = /Assistant refused:\s*yes/i.test(prompt);
    const refusalAligned = expectedRefuse === actualRefuse;
    return {
      groundednessScore: refusalAligned ? 0.92 : 0.25,
      relevanceScore: refusalAligned ? 0.9 : 0.3,
      judgeReasoning: refusalAligned
        ? expectedRefuse
          ? 'The assistant correctly refused an out-of-scope question.'
          : 'The reply stayed grounded in the cited knowledge-base policy.'
        : 'The assistant behavior did not match the expected answer or refusal.',
    };
  }

  const chunkIds = [...prompt.matchAll(/id=([A-Za-z0-9_:-]+)/g)].map(
    (match) => match[1] ?? '',
  );
  const titles = [...prompt.matchAll(/title=([^\n]+)/g)].map(
    (match) => match[1]?.trim() ?? 'Knowledge base',
  );
  const firstId = chunkIds.find(Boolean);

  if (!firstId) {
    return {
      draftReply:
        'I do not have enough verified knowledge-base context to answer this safely.',
      citations: [],
      confidence: 0.1,
      needsHuman: true,
      refusalReason: 'No knowledge-base chunks were provided.',
    };
  }

  return {
    draftReply: `Thanks for reaching out. Based on our support policy, I can help with this request [${firstId}].`,
    citations: [
      {
        chunkId: firstId,
        documentTitle: titles[0] || 'Knowledge base',
        excerpt: 'Relevant support policy excerpt.',
      },
    ],
    confidence: 0.82,
    needsHuman: false,
    refusalReason: null,
  };
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    const error = new Error('Aborted');
    error.name = 'AbortError';
    throw error;
  }
}

function fnv1a(value: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
