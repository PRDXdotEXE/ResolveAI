import type { EvalErrorKind } from '@resolveai/shared';
import { AppError } from '../errors.js';
import { isAbortError } from '../rag/timeout.js';

export type ClassifiedEvalError = {
  kind: EvalErrorKind;
  message: string;
};

export function classifyEvalError(error: unknown): ClassifiedEvalError {
  const message = errorMessage(error);

  if (isRateLimitError(error, message)) {
    return { kind: 'RATE_LIMIT', message };
  }
  if (isTimeoutError(error, message)) {
    return { kind: 'TIMEOUT', message };
  }
  if (isProviderError(error, message)) {
    return { kind: 'PROVIDER', message };
  }
  return { kind: 'INFRA', message };
}

export function isRetryableEvalError(error: unknown): boolean {
  const classified = classifyEvalError(error);
  return classified.kind === 'RATE_LIMIT' || classified.kind === 'PROVIDER';
}

function isRateLimitError(error: unknown, message: string): boolean {
  if (error instanceof AppError && error.status === 429) {
    return true;
  }
  return /\b429\b/.test(message) || /rate[- ]limit/i.test(message);
}

function isTimeoutError(error: unknown, message: string): boolean {
  if (isAbortError(error)) {
    return true;
  }
  if (error instanceof AppError && error.code === 'AI_TIMEOUT') {
    return true;
  }
  return /timed? ?out|timeout/i.test(message);
}

function isProviderError(error: unknown, message: string): boolean {
  if (error instanceof AppError) {
    return (
      error.code === 'AI_PROVIDER_ERROR' ||
      error.code === 'AI_UNAVAILABLE' ||
      error.code === 'AI_INVALID_RESPONSE'
    );
  }
  return /gemini|embedding provider|AI_PROVIDER/i.test(message);
}

function errorMessage(error: unknown): string {
  if (error instanceof AppError) {
    return error.message;
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'The eval case failed';
}
