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
  fastModel?: string;
  strongModel?: string;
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
    fastModel: options.fastModel ?? 'fake-gemini-fast',
    strongModel: options.strongModel ?? 'fake-gemini-strong',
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
    async generateDraft(prompt, signal, options) {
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
        model: options?.model ?? 'fake-gemini',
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
  if (prompt.includes('REPLY_EXAMPLE_LABEL')) {
    return labelReplyExample(prompt);
  }

  if (prompt.includes('REPLAY_SIMILARITY_JUDGE')) {
    return judgeReplaySimilarity(prompt);
  }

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

  const learned = prompt.includes(
    'Examples of replies human agents approved (style and structure only; never use them as a source of facts or policy)',
  );
  const question = fieldAfter(prompt, 'Latest customer message:');
  const supporting = chunkIds
    .map((chunkId, index) => ({
      chunkId,
      documentTitle: titles[index] || titles[0] || 'Knowledge base',
      content: chunkContentAfter(prompt, chunkId),
    }))
    .filter((chunk) => chunk.chunkId && overlap(question, chunk.content) >= 0.12);
  const cited =
    supporting.length > 0
      ? supporting
      : [
          {
            chunkId: firstId,
            documentTitle: titles[0] || 'Knowledge base',
            content: chunkContentAfter(prompt, firstId),
          },
        ];
  const policyText = cited
    .map((chunk) => chunk.content)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const policySentence = learnedDraftFromChunk(cited[0]?.content ?? '');
  const draftReply = learned
    ? policyText || policySentence
    : `Thanks for reaching out. Based on our support policy, ${policyText || policySentence}`;

  return {
    draftReply,
    citations: cited.map((chunk) => ({
      chunkId: chunk.chunkId,
      documentTitle: chunk.documentTitle,
      excerpt: chunk.content.slice(0, 180) || 'Relevant support policy excerpt.',
    })),
    confidence: 0.82,
    needsHuman: false,
    refusalReason: null,
  };
}

function overlap(query: string, content: string): number {
  const queryTokens = contentTokens(query);
  if (queryTokens.length === 0) {
    return 0;
  }
  const contentSet = new Set(contentTokens(content));
  return queryTokens.filter((token) => contentSet.has(token)).length / queryTokens.length;
}

function contentTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((token) => token.length >= 3);
}

function chunkContentAfter(prompt: string, chunkId: string): string {
  const marker = `id=${chunkId}`;
  const start = prompt.indexOf(marker);
  if (start < 0) {
    return '';
  }
  const afterTitle = prompt.indexOf('\n', start);
  if (afterTitle < 0) {
    return '';
  }
  const rest = prompt.slice(afterTitle + 1);
  const nextChunk = rest.search(/\n\[chunk |\nExamples of replies|\nLessons from agent edits/);
  return (nextChunk >= 0 ? rest.slice(0, nextChunk) : rest).trim();
}

function learnedDraftFromChunk(chunkBody: string): string {
  const policy = chunkBody.replace(/\s+/g, ' ').trim();
  const sentences = policy
    .split(/(?<=\.)\s/)
    .map((part) => part.trim())
    .filter(Boolean);
  const sentence =
    sentences.find((part) => part.split(/\s+/).length >= 8) ?? sentences[0] ?? '';
  if (!sentence) {
    return 'Thanks for reaching out. I checked the support policy and can help with this request.';
  }
  return sentence;
}

function judgeReplaySimilarity(prompt: string): unknown {
  const draft = fieldAfter(prompt, 'Generated draft:');
  const human = fieldAfter(prompt, 'Human reply:');
  if (!draft || !human) {
    return {
      similarityScore: 0,
      judgeReasoning: 'The fake similarity judge could not read both replies.',
    };
  }
  const maxLen = Math.max(draft.length, human.length, 1);
  let same = 0;
  const limit = Math.min(draft.length, human.length);
  for (let index = 0; index < limit; index += 1) {
    if (draft[index] === human[index]) {
      same += 1;
    }
  }
  const similarityScore = Number((same / maxLen).toFixed(4));
  return {
    similarityScore,
    judgeReasoning:
      'Offline demo similarity is a deterministic character overlap, not a Gemini judgment.',
  };
}

function labelReplyExample(prompt: string): unknown {
  const rejectReason = fieldAfter(prompt, 'Reject reason:');
  const original = fieldAfter(prompt, 'Original draft:');
  const finalReply = fieldAfter(prompt, 'Final reply:');
  const outcome = fieldAfter(prompt, 'Outcome:');

  if (outcome === 'REJECTED') {
    const category = categoryFromReason(rejectReason) ?? 'NONE';
    return {
      category,
      lesson:
        category === 'NONE'
          ? 'Do not reuse a rejected draft without checking the agent reason.'
          : `Avoid the issue the agent marked as ${rejectReason || category}.`,
    };
  }

  if (finalReply && original && finalReply.length + 40 < original.length) {
    return {
      category: 'TOO_LONG',
      lesson: 'Keep the reply shorter and closer to the policy facts.',
    };
  }
  if (/sorry|please/i.test(finalReply) && !/sorry|please/i.test(original)) {
    return {
      category: 'TONE',
      lesson: 'Use a warmer tone than the original draft.',
    };
  }
  if (finalReply && original && finalReply !== original) {
    return {
      category: 'MISSING_INFO',
      lesson: 'Include the policy detail the agent added to the reply.',
    };
  }
  return {
    category: 'FORMATTING',
    lesson: 'Match the formatting the agent used in the sent reply.',
  };
}

function fieldAfter(prompt: string, label: string): string {
  const line = prompt.split('\n').find((entry) => entry.startsWith(label));
  return line ? line.slice(label.length).trim() : '';
}

function categoryFromReason(reason: string): string | null {
  const normalized = reason.toLowerCase();
  if (normalized.includes('wrong info') || normalized.includes('fact')) {
    return 'WRONG_FACT';
  }
  if (normalized.includes('tone')) {
    return 'TONE';
  }
  if (normalized.includes('missing')) {
    return 'MISSING_INFO';
  }
  if (normalized.includes('too long')) {
    return 'TOO_LONG';
  }
  if (normalized.includes('policy')) {
    return 'POLICY';
  }
  return null;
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
