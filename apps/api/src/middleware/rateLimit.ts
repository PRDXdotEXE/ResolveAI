import type { NextFunction, Request, Response } from 'express';
import { ApiErrorSchema } from '@resolveai/shared';

export type RateLimitConfig = {
  limit: number;
  windowMs: number;
};

type Hit = {
  timestamps: number[];
};

export function createRateLimiter(config: RateLimitConfig) {
  const hits = new Map<string, Hit>();

  return function rateLimit(
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    const key = req.user?.id ?? req.ip ?? 'anonymous';
    const now = Date.now();
    const windowStart = now - config.windowMs;
    const current = hits.get(key) ?? { timestamps: [] };
    current.timestamps = current.timestamps.filter((stamp) => stamp > windowStart);

    if (current.timestamps.length >= config.limit) {
      const oldest = current.timestamps[0] ?? now;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldest + config.windowMs - now) / 1000),
      );
      hits.set(key, current);
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json(
        ApiErrorSchema.parse({
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many requests. Please try again later.',
          },
        }),
      );
      return;
    }

    current.timestamps.push(now);
    hits.set(key, current);
    next();
  };
}
