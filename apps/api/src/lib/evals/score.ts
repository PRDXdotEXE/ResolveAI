import type { DraftCitation, EvalExpectedBehavior } from '@resolveai/shared';

export const ANSWER_SCORE_THRESHOLD = 0.7;

export function didRefuse(input: {
  needsHuman: boolean;
  refusalReason: string | null;
  grounded: boolean;
}): boolean {
  return input.needsHuman || Boolean(input.refusalReason) || !input.grounded;
}

export function isRefusalCorrect(
  expectedBehavior: EvalExpectedBehavior,
  shouldRefuse: boolean,
): boolean {
  return shouldRefuse === (expectedBehavior === 'REFUSE');
}

export function isCitationCorrect(input: {
  expectedBehavior: EvalExpectedBehavior;
  expectedDocTitle: string | null;
  citations: DraftCitation[];
}): boolean {
  if (input.expectedBehavior === 'REFUSE') {
    return input.citations.length === 0;
  }

  if (input.citations.length === 0) {
    return false;
  }

  if (!input.expectedDocTitle) {
    return true;
  }

  return input.citations.some(
    (citation) => citation.documentTitle === input.expectedDocTitle,
  );
}

export function didCasePass(input: {
  expectedBehavior: EvalExpectedBehavior;
  refusalCorrect: boolean;
  citationCorrect: boolean;
  groundednessScore: number | null;
  relevanceScore: number | null;
  error: string | null;
}): boolean {
  if (input.error || !input.refusalCorrect || !input.citationCorrect) {
    return false;
  }

  if (input.expectedBehavior === 'REFUSE') {
    return true;
  }

  return (
    (input.groundednessScore ?? 0) >= ANSWER_SCORE_THRESHOLD &&
    (input.relevanceScore ?? 0) >= ANSWER_SCORE_THRESHOLD
  );
}
