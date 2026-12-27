import type { NextFunction, Request, Response } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { verifyAuthToken } from '../lib/auth.js';
import { AppError } from '../lib/errors.js';

export function createRequireAuth(db: PrismaClient) {
  return async function requireAuth(
    req: Request,
    _res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const header = req.header('authorization');
      if (!header?.startsWith('Bearer ')) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
      }

      const token = header.slice('Bearer '.length).trim();
      if (!token) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
      }

      const payload = verifyAuthToken(token);
      const user = await db.user.findUnique({ where: { id: payload.sub } });
      if (!user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
      }

      req.user = user;
      next();
    } catch (error) {
      next(error);
    }
  };
}
