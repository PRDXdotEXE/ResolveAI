import type { NextFunction, Request, Response } from 'express';
import { ApiErrorSchema } from '@resolveai/shared';
import { AppError, isAppError } from '../lib/errors.js';

export function notFoundHandler(
  _req: Request,
  _res: Response,
  next: NextFunction,
): void {
  next(new AppError(404, 'NOT_FOUND', 'Route not found'));
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (isInvalidJsonError(err)) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid JSON body');
    return;
  }

  if (isPayloadTooLargeError(err)) {
    sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Request body too large');
    return;
  }

  if (isAppError(err)) {
    sendError(res, err.status, err.code, err.message, err.details);
    return;
  }

  if (isMalformedRequestError(err)) {
    sendError(res, 400, 'VALIDATION_ERROR', 'Invalid request');
    return;
  }

  console.error(err);
  sendError(res, 500, 'INTERNAL_ERROR', 'Internal server error');
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown,
): void {
  const body = ApiErrorSchema.parse({
    error: details === undefined ? { code, message } : { code, message, details },
  });
  res.status(status).json(body);
}

function isInvalidJsonError(err: unknown): boolean {
  return (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as { status?: number }).status === 400 &&
    'body' in err
  );
}

function isPayloadTooLargeError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }

  const candidate = err as {
    type?: unknown;
    status?: unknown;
    statusCode?: unknown;
  };

  return (
    candidate.type === 'entity.too.large' ||
    candidate.status === 413 ||
    candidate.statusCode === 413
  );
}

function isMalformedRequestError(err: unknown): boolean {
  if (err instanceof URIError) {
    return true;
  }

  if (typeof err !== 'object' || err === null) {
    return false;
  }

  const candidate = err as {
    status?: unknown;
    statusCode?: unknown;
    type?: unknown;
  };

  if (candidate.type === 'entity.parse.failed') {
    return true;
  }

  return candidate.status === 400 || candidate.statusCode === 400;
}
