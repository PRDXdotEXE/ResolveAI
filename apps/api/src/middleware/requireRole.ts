import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@resolveai/shared';
import { AppError } from '../lib/errors.js';

export function requireRole(...roles: UserRole[]) {
  return function requireRoleMiddleware(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): void {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient permissions'));
      return;
    }

    next();
  };
}
