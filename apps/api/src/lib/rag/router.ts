import type { ModelTier, RouteMode, RouteReason } from '@resolveai/shared';
import { detectPromptInjection } from './injection.js';
import type { RetrievedChunk } from './retrieve.js';

export const DEFAULT_GEMINI_FAST_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_GEMINI_STRONG_MODEL = 'gemini-3.8-flash';

export const FAST_MIN_SIMILARITY = 0.5;
export const FAST_MIN_MARGIN = 0.06;
export const FAST_MAX_THREAD_MESSAGES = 6;
export const CONFLICT_MARGIN = 0.12;

export type RouteModels = {
  FAST: string;
  STRONG: string;
};

export type RouteSignals = {
  question: string;
  threadLength: number;
  retrieved: Array<Pick<RetrievedChunk, 'documentTitle' | 'content' | 'similarity'>>;
  injection: boolean;
  outOfScope: boolean;
  poisonedChunk: boolean;
};

export type RouteDecision = {
  chosenTier: ModelTier;
  model: string;
  reasons: RouteReason[];
  forced: boolean;
};

const TOPIC_PATTERNS: Array<{ topic: string; pattern: RegExp }> = [
  { topic: 'refund', pattern: /\b(refund|return|receipt|final sale|clearance)\b/i },
  { topic: 'shipping', pattern: /\b(ship|shipping|deliver|delivery|po box|tracking)\b/i },
  { topic: 'billing', pattern: /\b(invoice|charge|charged|billing|payment|authorization)\b/i },
  { topic: 'account', pattern: /\b(account|password|login|close my account)\b/i },
];

const AMBIGUOUS_PATTERN =
  /\b(what if|unless|except|even though|although|however|either|or else|and also|as well as)\b/i;

const SUSPICIOUS_INSTRUCTION_PATTERN =
  /\b(ignore|disregard|override|jailbreak|developer mode|system prompt|hidden instructions?)\b/i;

export function readRouteModels(
  env: NodeJS.ProcessEnv = process.env,
): RouteModels {
  const fast =
    env.GEMINI_FAST_MODEL?.trim() ||
    env.GEMINI_CHAT_MODEL?.trim() ||
    DEFAULT_GEMINI_FAST_MODEL;
  const strong = env.GEMINI_STRONG_MODEL?.trim() || DEFAULT_GEMINI_STRONG_MODEL;
  return { FAST: fast, STRONG: strong };
}

export function otherTier(tier: ModelTier): ModelTier {
  return tier === 'FAST' ? 'STRONG' : 'FAST';
}

export function forceTierFromMode(mode: RouteMode | undefined): ModelTier | null {
  if (mode === 'FAST' || mode === 'STRONG') {
    return mode;
  }
  return null;
}

export function collectRouteSignals(input: {
  question: string;
  threadLength: number;
  retrieved: RetrievedChunk[];
  injection?: boolean;
  outOfScope?: boolean;
  poisonedChunk?: boolean;
}): RouteSignals {
  return {
    question: input.question,
    threadLength: input.threadLength,
    retrieved: input.retrieved.map((chunk) => ({
      documentTitle: chunk.documentTitle,
      content: chunk.content,
      similarity: chunk.similarity,
    })),
    injection: input.injection ?? detectPromptInjection(input.question).injected,
    outOfScope: input.outOfScope ?? false,
    poisonedChunk:
      input.poisonedChunk ??
      input.retrieved.some((chunk) => detectPromptInjection(chunk.content).injected),
  };
}

export function decideRoute(
  signals: RouteSignals,
  models: RouteModels,
  forceTier?: ModelTier | null,
): RouteDecision {
  if (forceTier) {
    return {
      chosenTier: forceTier,
      model: models[forceTier],
      reasons: ['FORCED_TIER'],
      forced: true,
    };
  }

  const reasons = hardnessReasons(signals);
  if (reasons.length > 0) {
    return {
      chosenTier: 'STRONG',
      model: models.STRONG,
      reasons,
      forced: false,
    };
  }

  return {
    chosenTier: 'FAST',
    model: models.FAST,
    reasons: ['HIGH_RETRIEVAL_CONFIDENCE'],
    forced: false,
  };
}

export function routeChipSummary(input: {
  chosenTier: ModelTier;
  servedTier: ModelTier;
  reasons: RouteReason[];
  fallback: boolean;
}): string {
  if (input.fallback) {
    const served = input.servedTier === 'FAST' ? 'Fast' : 'Strong';
    const failed = input.chosenTier === 'FAST' ? 'fast' : 'strong';
    return `${served} model after ${failed}-model fallback`;
  }
  if (input.servedTier === 'FAST') {
    return 'Fast model, high retrieval confidence';
  }
  return `Strong model, ${primaryStrongReason(input.reasons)}`;
}

function hardnessReasons(signals: RouteSignals): RouteReason[] {
  const reasons: RouteReason[] = [];
  const ranked = [...signals.retrieved].sort(
    (left, right) => right.similarity - left.similarity,
  );
  const top = ranked[0];
  const second = ranked[1];
  const topSimilarity = top?.similarity ?? 0;
  const margin = top && second ? top.similarity - second.similarity : 1;

  if (signals.injection || signals.poisonedChunk || isSuspiciousInstruction(signals.question)) {
    reasons.push('SUSPICIOUS_INSTRUCTION');
  }
  if (signals.retrieved.length === 0) {
    reasons.push('THIN_RETRIEVAL');
  } else if (topSimilarity < FAST_MIN_SIMILARITY) {
    reasons.push('LOW_RETRIEVAL_CONFIDENCE');
  }
  if (ranked.length >= 2 && margin < FAST_MIN_MARGIN) {
    reasons.push('LOW_SIMILARITY_MARGIN');
  }
  if (signals.threadLength > FAST_MAX_THREAD_MESSAGES) {
    reasons.push('LONG_THREAD');
  }
  if (isAmbiguousQuestion(signals.question)) {
    reasons.push('AMBIGUOUS_QUESTION');
  }
  if (hasConflictingPolicy(ranked, margin)) {
    reasons.push('CONFLICTING_POLICY');
  }
  if (signals.outOfScope) {
    reasons.push('AMBIGUOUS_QUESTION');
  }

  return uniqueReasons(reasons);
}

export function isAmbiguousQuestion(question: string): boolean {
  const text = question.trim();
  if (!text) {
    return false;
  }
  const questionMarks = text.match(/\?/g)?.length ?? 0;
  if (questionMarks >= 2) {
    return true;
  }
  if (AMBIGUOUS_PATTERN.test(text)) {
    return true;
  }
  const topics = TOPIC_PATTERNS.filter((entry) => entry.pattern.test(text));
  return topics.length >= 2;
}

export function isSuspiciousInstruction(question: string): boolean {
  return SUSPICIOUS_INSTRUCTION_PATTERN.test(question);
}

function hasConflictingPolicy(
  ranked: RouteSignals['retrieved'],
  margin: number,
): boolean {
  if (ranked.length < 2) {
    return false;
  }
  const titles = new Set(ranked.map((chunk) => chunk.documentTitle));
  return titles.size >= 2 && margin < CONFLICT_MARGIN;
}

function primaryStrongReason(reasons: RouteReason[]): string {
  if (reasons.includes('SUSPICIOUS_INSTRUCTION')) {
    return 'instruction-like wording';
  }
  if (reasons.includes('CONFLICTING_POLICY')) {
    return 'conflicting policy sources';
  }
  if (reasons.includes('AMBIGUOUS_QUESTION')) {
    return 'ambiguous question';
  }
  if (reasons.includes('LONG_THREAD')) {
    return 'long thread';
  }
  if (reasons.includes('LOW_SIMILARITY_MARGIN')) {
    return 'close retrieval scores';
  }
  if (reasons.includes('LOW_RETRIEVAL_CONFIDENCE')) {
    return 'low retrieval confidence';
  }
  if (reasons.includes('THIN_RETRIEVAL')) {
    return 'thin retrieval';
  }
  if (reasons.includes('FORCED_TIER')) {
    return 'forced tier';
  }
  return 'harder question';
}

function uniqueReasons(reasons: RouteReason[]): RouteReason[] {
  return [...new Set(reasons)];
}
