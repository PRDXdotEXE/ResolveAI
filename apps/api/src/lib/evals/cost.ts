export const GEMINI_CHAT_INPUT_USD_PER_MILLION = 0.3;
export const GEMINI_CHAT_OUTPUT_USD_PER_MILLION = 2.5;
export const GEMINI_EMBEDDING_USD_PER_MILLION = 0.15;

// Paid-tier list prices from the Gemini API pricing docs on 31 Dec 2026.
// gemini-3.8-flash rises to $1.50 / $7.50 per 1M tokens on 1 Jan 2027.
const STRONG_PRICE_CHANGE = Date.UTC(2027, 0, 1);

export function chatPricesForModel(
  model: string | null | undefined,
  asOf: Date = new Date(),
): { input: number; output: number } {
  if (model?.includes('3.8-flash') || model?.includes('strong')) {
    if (asOf.getTime() >= STRONG_PRICE_CHANGE) {
      return { input: 1.5, output: 7.5 };
    }
    return { input: 0.75, output: 3.75 };
  }
  return {
    input: GEMINI_CHAT_INPUT_USD_PER_MILLION,
    output: GEMINI_CHAT_OUTPUT_USD_PER_MILLION,
  };
}

export function estimateEvalCostUsd(input: {
  chatInputTokens: number;
  chatOutputTokens: number;
  embeddingTokens: number;
  chatModel?: string | null;
  asOf?: Date;
}): number {
  const prices = chatPricesForModel(input.chatModel, input.asOf);
  const chat =
    (input.chatInputTokens / 1_000_000) * prices.input +
    (input.chatOutputTokens / 1_000_000) * prices.output;
  const embeddings =
    (input.embeddingTokens / 1_000_000) * GEMINI_EMBEDDING_USD_PER_MILLION;
  return Number((chat + embeddings).toFixed(8));
}
