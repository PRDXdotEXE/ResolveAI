export type EmbeddingProvider = {
  embed(texts: string[], signal?: AbortSignal): Promise<number[][]>;
};

export type LlmGenerationResult = {
  raw: unknown;
  latencyMs: number;
  tokenCost: number | null;
  promptTokens: number | null;
  completionTokens: number | null;
  model: string;
};

export type LlmProvider = {
  generateDraft(prompt: string, signal?: AbortSignal): Promise<LlmGenerationResult>;
};

export type AiRuntime = {
  llm: LlmProvider;
  embeddings: EmbeddingProvider;
  timeoutMs: number;
  topK: number;
  minSimilarity: number;
  chatModel: string;
  embeddingModel: string;
  draftRateLimit: { limit: number; windowMs: number };
  kbRateLimit: { limit: number; windowMs: number };
  evalRateLimit: { limit: number; windowMs: number };
};
