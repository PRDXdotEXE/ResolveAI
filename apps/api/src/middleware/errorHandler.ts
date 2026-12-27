import type { NextFunction, Request, Response } from 'express';
import { ApiErrorSchema } from '@resolveai/shared';
import { AppError, isAppError } from '../lib/errors.js';

export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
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

  if (isAppError(err)) {
    sendError(res, err.status, err.code, err.message, err.details);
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
