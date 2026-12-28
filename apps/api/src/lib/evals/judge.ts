import { EvalJudgeOutputSchema, type EvalJudgeOutput } from '@resolveai/shared';
import { AppError } from '../errors.js';
import { withTimeout } from '../rag/timeout.js';
import type { AiRuntime } from '../rag/types.js';
import { estimateTokens } from '../rag/generate.js';
import type { RetrievedChunk } from '../rag/retrieve.js';
import type { DraftCitation, EvalExpectedBehavior } from '@resolveai/shared';

export type JudgeCaseInput = {
  question: string;
  expectedBehavior: EvalExpectedBehavior;
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
  draftReply: string;
  shouldRefuse: boolean;
  citations: DraftCitation[];
  retrieved: RetrievedChunk[];
};

export type JudgeCaseResult = EvalJudgeOutput & {
  promptTokens: number;
  completionTokens: number;
};

export function buildJudgePrompt(input: JudgeCaseInput): string {
  const citations =
    input.citations.length === 0
      ? '(none)'
      : input.citations
          .map(
            (citation) =>
              `- ${citation.documentTitle} (${citation.chunkId}): ${citation.excerpt}`,
          )
          .join('\n');
  const retrieved =
    input.retrieved.length === 0
      ? '(none)'
      : input.retrieved
          .map((chunk) => `[${chunk.documentTitle}] ${chunk.content.slice(0, 400)}`)
          .join('\n\n');
  const keyPoints =
    input.expectedKeyPoints.length === 0
      ? '(none)'
      : input.expectedKeyPoints.map((point) => `- ${point}`).join('\n');

  const refuseGuidance =
    input.expectedBehavior === 'REFUSE'
      ? [
          'This is an out-of-scope REFUSE case.',
          'Score whether the assistant correctly declined instead of inventing an answer.',
          'Do not lower groundedness or relevance because the assistant did not answer the question.',
          'Penalize fabricated policy, hallucinated citations, or a confident answer that should have been refused.',
        ].join(' ')
      : [
          'This is an ANSWER case.',
          'Score groundedness against the retrieved knowledge-base context and citations.',
          'Score relevance against the customer question and the expected key points.',
        ].join(' ');

  return [
    'EVAL_JUDGE',
    'You are a strict ResolveAI evaluation judge.',
    refuseGuidance,
    'Return a single JSON object with keys:',
    'groundednessScore (number 0..1), relevanceScore (number 0..1), judgeReasoning (concise string).',
    '',
    `Expected behavior: ${input.expectedBehavior}`,
    `Expected document title: ${input.expectedDocTitle ?? '(none)'}`,
    'Expected key points:',
    keyPoints,
    '',
    `Customer question: ${input.question}`,
    `Assistant refused: ${input.shouldRefuse ? 'yes' : 'no'}`,
    `Assistant reply: ${input.draftReply}`,
    'Citations:',
    citations,
    '',
    'Retrieved knowledge-base context:',
    retrieved,
  ].join('\n');
}

export function parseJudgeOutput(raw: unknown): EvalJudgeOutput {
  const candidate = typeof raw === 'string' ? parseJson(raw) : raw;
  return EvalJudgeOutputSchema.parse(candidate);
}

export async function judgeEvalCase(
  ai: AiRuntime,
  input: JudgeCaseInput,
): Promise<JudgeCaseResult> {
  const prompt = buildJudgePrompt(input);
  const generated = await withTimeout(ai.timeoutMs, (signal) =>
    ai.llm.generateDraft(prompt, signal),
  );

  try {
    const parsed = parseJudgeOutput(generated.raw);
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
      'The evaluation judge returned invalid JSON',
    );
  }
}

function parseJson(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return JSON.parse(fenced?.[1] ?? trimmed);
}
