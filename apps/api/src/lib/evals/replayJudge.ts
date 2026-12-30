import {
  ReplaySimilarityJudgeOutputSchema,
  type ReplaySimilarityJudgeOutput,
} from '@resolveai/shared';
import { AppError } from '../errors.js';
import { estimateTokens } from '../rag/generate.js';
import { withTimeout } from '../rag/timeout.js';
import type { AiRuntime } from '../rag/types.js';

export const REPLAY_SIMILARITY_JUDGE_MARKER = 'REPLAY_SIMILARITY_JUDGE';

export type SimilarityJudgeResult = ReplaySimilarityJudgeOutput & {
  promptTokens: number;
  completionTokens: number;
};

export function buildSimilarityJudgePrompt(input: {
  question: string;
  draft: string;
  humanReply: string;
}): string {
  return [
    REPLAY_SIMILARITY_JUDGE_MARKER,
    'You are a strict ResolveAI evaluation judge.',
    'Score how similar the generated draft is to the human reply that was actually sent.',
    'Judge meaning and required policy details. Ignore harmless wording differences.',
    'Do not reward a draft that copies personal details from another customer.',
    'Return a single JSON object with keys:',
    'similarityScore (number 0..1), judgeReasoning (concise string).',
    '',
    `Customer question: ${input.question}`,
    `Generated draft: ${input.draft}`,
    `Human reply: ${input.humanReply}`,
  ].join('\n');
}

export async function judgeReplaySimilarity(
  ai: AiRuntime,
  input: { question: string; draft: string; humanReply: string },
): Promise<SimilarityJudgeResult> {
  const prompt = buildSimilarityJudgePrompt(input);
  const generated = await withTimeout(ai.timeoutMs, (signal) =>
    ai.llm.generateDraft(prompt, signal),
  );

  try {
    const candidate =
      typeof generated.raw === 'string' ? JSON.parse(generated.raw) : generated.raw;
    const parsed = ReplaySimilarityJudgeOutputSchema.parse(candidate);
    return {
      ...parsed,
      promptTokens: generated.promptTokens ?? estimateTokens(prompt),
      completionTokens:
        generated.completionTokens ?? estimateTokens(String(generated.raw ?? '')),
    };
  } catch {
    throw new AppError(
      502,
      'AI_INVALID_RESPONSE',
      'The replay similarity judge returned invalid JSON',
    );
  }
}
