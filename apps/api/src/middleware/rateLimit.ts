import type { NextFunction, Request, Response } from 'express';
import { ApiErrorSchema } from '@resolveai/shared';

export type RateLimitConfig = {
  limit: number;
  windowMs: number;
};

export type RateLimitDecision =
  | { ok: true }
  | { ok: false; retryAfterSec: number };

export type MemoryRateLimiter = {
  take(key: string, now?: number): RateLimitDecision;
};

export type RateLimitSettings = {
  auth: RateLimitConfig;
  message: RateLimitConfig;
};

export type AppRateLimiters = {
  auth: MemoryRateLimiter;
  message: MemoryRateLimiter;
};

type Hit = {
  timestamps: number[];
};

const RATE_LIMIT_MESSAGE = 'Too many requests. Please try again later.';
const PRUNE_EVERY_TAKES = 256;

export const DEFAULT_AUTH_RATE_LIMIT: RateLimitConfig = {
  limit: 30,
  windowMs: 15 * 60_000,
};

export const DEFAULT_MESSAGE_RATE_LIMIT: RateLimitConfig = {
  limit: 60,
  windowMs: 60_000,
};

export function readRateLimitSettings(
  overrides: Partial<RateLimitSettings> = {},
): RateLimitSettings {
  return {
    auth: overrides.auth ?? readEnvLimit('RATE_LIMIT_AUTH', DEFAULT_AUTH_RATE_LIMIT),
    message:
      overrides.message ??
      readEnvLimit('RATE_LIMIT_MESSAGE', DEFAULT_MESSAGE_RATE_LIMIT),
  };
}

export function createMemoryRateLimiter(config: RateLimitConfig): MemoryRateLimiter {
  const hits = new Map<string, Hit>();
  let takes = 0;

  return {
    take(key: string, now = Date.now()): RateLimitDecision {
      takes += 1;
      if (takes % PRUNE_EVERY_TAKES === 0) {
        pruneExpired(hits, now, config.windowMs);
      }

      const windowStart = now - config.windowMs;
      const current = hits.get(key) ?? { timestamps: [] };
      current.timestamps = current.timestamps.filter((stamp) => stamp > windowStart);

      if (current.timestamps.length >= config.limit) {
        const oldest = current.timestamps[0] ?? now;
        hits.set(key, current);
        return {
          ok: false,
          retryAfterSec: Math.max(
            1,
            Math.ceil((oldest + config.windowMs - now) / 1000),
          ),
        };
      }

      current.timestamps.push(now);
      hits.set(key, current);
      return { ok: true };
    },
  };
}

export function createAppRateLimiters(
  settings: RateLimitSettings = readRateLimitSettings(),
): AppRateLimiters {
  return {
    auth: createMemoryRateLimiter(settings.auth),
    message: createMemoryRateLimiter(settings.message),
  };
}

export function createRateLimiter(
  config: RateLimitConfig,
  limiter: MemoryRateLimiter = createMemoryRateLimiter(config),
) {
  return function rateLimit(
    req: Request,
    res: Response,
    next: NextFunction,
  ): void {
    const decision = limiter.take(rateLimitKey(req.user?.id, clientIpFromRequest(req)));
    if (!decision.ok) {
      sendRateLimited(res, decision.retryAfterSec);
      return;
    }
    next();
  };
}

export function consumeRateLimit(
  limiter: MemoryRateLimiter,
  key: string,
): RateLimitDecision {
  return limiter.take(key);
}

export function rateLimitKey(userId: string | undefined, ip: string | undefined): string {
  if (userId) {
    return `user:${userId}`;
  }
  return `ip:${normalizeIp(ip)}`;
}

export function clientIpFromRequest(req: Request): string {
  return normalizeIp(req.ip ?? req.socket.remoteAddress);
}

export function clientIpFromForwarded(
  forwarded: string | string[] | undefined,
  fallback: string | undefined,
): string {
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const first = raw?.split(',')[0]?.trim();
  return normalizeIp(first || fallback);
}

export function sendRateLimited(res: Response, retryAfterSec: number): void {
  res.setHeader('Retry-After', String(retryAfterSec));
  res.status(429).json(
    ApiErrorSchema.parse({
      error: {
        code: 'RATE_LIMITED',
        message: RATE_LIMIT_MESSAGE,
      },
    }),
  );
}

export function rateLimitedSocketError(): { code: 'RATE_LIMITED'; message: string } {
  return { code: 'RATE_LIMITED', message: RATE_LIMIT_MESSAGE };
}

function pruneExpired(
  hits: Map<string, Hit>,
  now: number,
  windowMs: number,
): void {
  const windowStart = now - windowMs;
  for (const [key, hit] of hits) {
    hit.timestamps = hit.timestamps.filter((stamp) => stamp > windowStart);
    if (hit.timestamps.length === 0) {
      hits.delete(key);
    }
  }
}

function readEnvLimit(prefix: string, fallback: RateLimitConfig): RateLimitConfig {
  const limit = readPositiveInt(process.env[`${prefix}_MAX`], fallback.limit);
  const windowMs = readPositiveInt(
    process.env[`${prefix}_WINDOW_MS`],
    fallback.windowMs,
  );
  return { limit, windowMs };
}

function readPositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export function normalizeIp(value: string | undefined): string {
  if (!value) {
    return 'unknown';
  }
  return value.startsWith('::ffff:') ? value.slice('::ffff:'.length) : value;
}

export function isTrustedProxyAddress(address: string): boolean {
  const ip = normalizeIp(address);
  if (ip === '127.0.0.1' || ip === '::1' || ip === 'localhost') {
    return true;
  }
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) {
    return true;
  }
  if (ip.startsWith('172.')) {
    const second = Number(ip.split('.')[1]);
    return Number.isInteger(second) && second >= 16 && second <= 31;
  }
  return false;
}
