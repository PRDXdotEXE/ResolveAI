import { ApiErrorSchema } from '@resolveai/shared';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function parseApiErrorBody(body: unknown): {
  code: string;
  message: string;
  details?: unknown;
} | null {
  const parsed = ApiErrorSchema.safeParse(body);
  if (!parsed.success) {
    return null;
  }
  return parsed.data.error;
}

export function userFacingError(error: unknown): string {
  if (error instanceof ApiClientError) {
    return friendlyApiMessage(error);
  }

  if (error instanceof TypeError) {
    return 'Could not reach the ResolveAI API. Check that the server is running.';
  }

  if (error instanceof Error && error.message.trim()) {
    if (/failed to fetch|networkerror|load failed/i.test(error.message)) {
      return 'Could not reach the ResolveAI API. Check that the server is running.';
    }
    if (/too many requests/i.test(error.message)) {
      return 'Too many requests. Please wait a moment and try again.';
    }
    return error.message;
  }

  return 'Something went wrong. Please try again.';
}

export function friendlyApiMessage(error: ApiClientError): string {
  if (error.code === 'RATE_LIMITED' || error.status === 429) {
    return 'Too many requests. Please wait a moment and try again.';
  }
  if (error.status === 401 || error.code === 'UNAUTHORIZED') {
    return error.message || 'Please sign in to continue.';
  }
  if (error.status === 403 || error.code === 'FORBIDDEN') {
    return error.message || 'You do not have permission to do that.';
  }
  if (error.status === 404 || error.code === 'NOT_FOUND') {
    return error.message || 'That item could not be found.';
  }
  if (error.status === 409 || error.code === 'CONFLICT') {
    return error.message || 'That action is no longer available.';
  }
  if (
    error.code === 'AI_PROVIDER_ERROR' ||
    error.code === 'AI_INVALID_RESPONSE' ||
    error.code === 'AI_TIMEOUT' ||
    error.code === 'AI_UNAVAILABLE' ||
    error.status === 502 ||
    error.status === 504
  ) {
    return 'AI draft unavailable. Reply manually or retry.';
  }
  if (error.status === 503) {
    return error.message || 'The API is temporarily unavailable.';
  }
  return error.message || 'The request failed. Please try again.';
}

export function socketUserFacingError(error: { code: string; message: string }): string {
  if (error.code === 'RATE_LIMITED') {
    return 'Too many requests. Please wait a moment and try again.';
  }
  return userFacingError(new Error(error.message));
}

export function isApiClientError(error: unknown): error is ApiClientError {
  return error instanceof ApiClientError;
}
