export const GEMINI_CHAT_INPUT_USD_PER_MILLION = 0.3;
export const GEMINI_CHAT_OUTPUT_USD_PER_MILLION = 2.5;
export const GEMINI_EMBEDDING_USD_PER_MILLION = 0.15;

export function estimateEvalCostUsd(input: {
  chatInputTokens: number;
  chatOutputTokens: number;
  embeddingTokens: number;
}): number {
  const chat =
    (input.chatInputTokens / 1_000_000) * GEMINI_CHAT_INPUT_USD_PER_MILLION +
    (input.chatOutputTokens / 1_000_000) * GEMINI_CHAT_OUTPUT_USD_PER_MILLION;
  const embeddings =
    (input.embeddingTokens / 1_000_000) * GEMINI_EMBEDDING_USD_PER_MILLION;
  return Number((chat + embeddings).toFixed(8));
}
