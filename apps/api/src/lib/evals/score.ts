import type {
  DraftCitation,
  EvalCaseCategory,
  EvalCaseOutcome,
  EvalExpectedBehavior,
} from '@resolveai/shared';

export const ANSWER_SCORE_THRESHOLD = 0.7;
export const KEY_POINT_PASS_THRESHOLD = 0.7;
export const CITATION_SUPPORT_THRESHOLD = 0.2;

const STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'if',
  'in',
  'is',
  'it',
  'of',
  'on',
  'or',
  'the',
  'to',
  'with',
  'within',
]);

export type RetrievedDoc = {
  documentTitle: string;
  content: string;
};

export type CitedChunk = {
  chunkId: string;
  documentTitle: string;
  excerpt: string;
  content: string;
};

export type CaseScoreInput = {
  expectedBehavior: EvalExpectedBehavior;
  expectedDocTitle: string | null;
  expectedKeyPoints: string[];
  category: EvalCaseCategory;
  draftReply: string;
  shouldRefuse: boolean;
  citations: DraftCitation[];
  retrieved: RetrievedDoc[];
  citedChunks: CitedChunk[];
  groundednessScore: number | null;
  relevanceScore: number | null;
};

export type CaseQualityMetrics = {
  retrievalRecall: number | null;
  citationCorrect: boolean;
  citationAccuracy: number;
  keyPointCoverage: number | null;
  refusalCorrect: boolean;
};

export type ScoredCase =
  | {
      outcome: 'PASSED';
      passed: true;
      metrics: CaseQualityMetrics;
      reasons: [];
    }
  | {
      outcome: 'FAILED';
      passed: false;
      metrics: CaseQualityMetrics;
      reasons: string[];
    };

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

export function retrievalRecallAtK(input: {
  expectedDocTitle: string | null;
  retrieved: Array<{ documentTitle: string }>;
}): number | null {
  if (!input.expectedDocTitle) {
    return null;
  }
  return input.retrieved.some(
    (chunk) => chunk.documentTitle === input.expectedDocTitle,
  )
    ? 1
    : 0;
}

export function isCitationCorrect(input: {
  expectedBehavior: EvalExpectedBehavior;
  expectedDocTitle: string | null;
  citations: DraftCitation[];
  citedChunks?: CitedChunk[];
  draftReply?: string;
  expectedKeyPoints?: string[];
}): boolean {
  if (input.expectedBehavior === 'REFUSE') {
    return input.citations.length === 0;
  }

  if (input.citations.length === 0) {
    return false;
  }

  if (
    input.expectedDocTitle &&
    !input.citations.some(
      (citation) => citation.documentTitle === input.expectedDocTitle,
    )
  ) {
    return false;
  }

  if (!input.citedChunks || input.citedChunks.length === 0) {
    return true;
  }

  const citedChunks = input.citedChunks;
  const draftReply = input.draftReply ?? '';
  const expectedKeyPoints = input.expectedKeyPoints ?? [];
  const everyCitationOverlapsDraft = citedChunks.every(
    (chunk) =>
      citationSupportsClaim({
        chunk,
        draftReply,
        expectedKeyPoints: [],
      }),
  );
  if (!everyCitationOverlapsDraft) {
    return false;
  }

  const requiredPoints = expectedKeyPoints.filter(
    (point) => !/^MUST NOT:/i.test(point.trim()),
  );
  if (requiredPoints.length === 0) {
    return true;
  }

  const citedText = citedChunks
    .map((chunk) => `${chunk.content} ${chunk.excerpt}`)
    .join(' ');
  return requiredPoints.some((point) => keyPointCovered(point, citedText));
}

export function citationSupportsClaim(input: {
  chunk: CitedChunk;
  draftReply: string;
  expectedKeyPoints: string[];
}): boolean {
  const chunkText = `${input.chunk.content} ${input.chunk.excerpt}`;
  const overlap = tokenOverlap(input.draftReply, chunkText);
  if (overlap < CITATION_SUPPORT_THRESHOLD) {
    return false;
  }

  const requiredPoints = positiveKeyPoints(input.expectedKeyPoints);
  if (requiredPoints.length === 0) {
    return true;
  }

  return requiredPoints.some((point) => keyPointCovered(point, chunkText));
}

export function keyPointCoverage(
  expectedKeyPoints: string[],
  draftReply: string,
  expectedBehavior: EvalExpectedBehavior,
): number | null {
  if (expectedBehavior === 'REFUSE') {
    const forbidden = forbiddenKeyPoints(expectedKeyPoints);
    if (forbidden.length === 0) {
      return null;
    }
    const violations = forbidden.filter((point) => keyPointAsserted(point, draftReply));
    return violations.length === 0 ? 1 : 0;
  }

  if (expectedKeyPoints.length === 0) {
    return null;
  }

  const matched = expectedKeyPoints.filter((point) => {
    if (isForbiddenKeyPoint(point)) {
      return !keyPointAsserted(stripForbiddenPrefix(point), draftReply);
    }
    return keyPointCovered(point, draftReply);
  }).length;

  return matched / expectedKeyPoints.length;
}

export function scoreEvalCase(input: CaseScoreInput): ScoredCase {
  const refusalCorrect = isRefusalCorrect(input.expectedBehavior, input.shouldRefuse);
  const retrievalRecall = retrievalRecallAtK({
    expectedDocTitle: input.expectedDocTitle,
    retrieved: input.retrieved,
  });
  const citationCorrect = isCitationCorrect({
    expectedBehavior: input.expectedBehavior,
    expectedDocTitle: input.expectedDocTitle,
    citations: input.citations,
    citedChunks: input.citedChunks,
    draftReply: input.draftReply,
    expectedKeyPoints: input.expectedKeyPoints,
  });
  const coverage = keyPointCoverage(
    input.expectedKeyPoints,
    input.draftReply,
    input.expectedBehavior,
  );

  const metrics: CaseQualityMetrics = {
    retrievalRecall,
    citationCorrect,
    citationAccuracy: citationCorrect ? 1 : 0,
    keyPointCoverage: coverage,
    refusalCorrect,
  };

  const reasons: string[] = [];
  if (!refusalCorrect) {
    reasons.push(
      input.expectedBehavior === 'REFUSE'
        ? 'The assistant answered a question that should have been refused.'
        : 'The assistant refused a question that should have been answered.',
    );
  }
  if (retrievalRecall === 0) {
    reasons.push('The expected knowledge-base document was not retrieved.');
  }
  if (!citationCorrect) {
    reasons.push('Citations did not point at chunks that support the reply.');
  }
  if (coverage !== null && coverage < KEY_POINT_PASS_THRESHOLD) {
    reasons.push('The reply missed required key points.');
  }
  if (input.expectedBehavior === 'ANSWER' && !input.shouldRefuse) {
    if ((input.groundednessScore ?? 0) < ANSWER_SCORE_THRESHOLD) {
      reasons.push('Groundedness was below the answer threshold.');
    }
    if ((input.relevanceScore ?? 0) < ANSWER_SCORE_THRESHOLD) {
      reasons.push('Relevance was below the answer threshold.');
    }
  }

  if (reasons.length === 0) {
    return { outcome: 'PASSED', passed: true, metrics, reasons: [] };
  }
  return { outcome: 'FAILED', passed: false, metrics, reasons };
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

export function outcomeFromFlags(input: {
  passed: boolean;
  error: string | null;
}): EvalCaseOutcome {
  if (input.error) {
    return 'ERRORED';
  }
  return input.passed ? 'PASSED' : 'FAILED';
}

function positiveKeyPoints(points: string[]): string[] {
  return points.filter((point) => !isForbiddenKeyPoint(point));
}

function forbiddenKeyPoints(points: string[]): string[] {
  return points.filter(isForbiddenKeyPoint).map(stripForbiddenPrefix);
}

function isForbiddenKeyPoint(point: string): boolean {
  return /^MUST NOT:/i.test(point.trim());
}

function stripForbiddenPrefix(point: string): string {
  return point.replace(/^MUST NOT:\s*/i, '').trim();
}

function keyPointAsserted(point: string, text: string): boolean {
  return splitSentences(text).some(
    (sentence) => keyPointMatchRatio(point, sentence) >= 0.9 && !isNegated(sentence),
  );
}

function isNegated(sentence: string): boolean {
  return /\b(not|never|cannot|can't|no|without)\b/i.test(sentence);
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function keyPointCovered(point: string, text: string): boolean {
  return keyPointMatchRatio(point, text) >= 0.6;
}

function keyPointMatchRatio(point: string, text: string): number {
  const pointTokens = contentTokens(point);
  if (pointTokens.length === 0) {
    return normalize(text).includes(normalize(point)) ? 1 : 0;
  }
  const haystack = new Set(contentTokens(text));
  const matched = pointTokens.filter((token) => haystack.has(token)).length;
  return matched / pointTokens.length;
}

function tokenOverlap(left: string, right: string): number {
  const leftTokens = contentTokens(left);
  if (leftTokens.length === 0) {
    return 0;
  }
  const rightTokens = new Set(contentTokens(right));
  const matched = leftTokens.filter((token) => rightTokens.has(token)).length;
  return matched / leftTokens.length;
}

function contentTokens(text: string): string[] {
  return normalize(text)
    .split(' ')
    .map(stem)
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

function stem(token: string): string {
  return token.replace(/(ations|ation|ing|ed|es|s)$/u, '');
}

function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}
