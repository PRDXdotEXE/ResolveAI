import { Router, type Router as ExpressRouter } from 'express';
import {
  AuthResponseSchema,
  DemoLoginRequestSchema,
  LoginRequestSchema,
  MeResponseSchema,
  RegisterRequestSchema,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import {
  assertJwtSecretConfigured,
  hashPassword,
  signAuthToken,
  verifyPassword,
} from '../lib/auth.js';
import { AppError } from '../lib/errors.js';
import { isUniqueConstraintError } from '../lib/messages.js';
import { serializeUser } from '../lib/serialize.js';
import { parseWithSchema } from '../lib/validate.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import {
  createMemoryRateLimiter,
  createRateLimiter,
  DEFAULT_AUTH_RATE_LIMIT,
  type MemoryRateLimiter,
} from '../middleware/rateLimit.js';

export function createAuthRouter(
  db: PrismaClient,
  authLimiter: MemoryRateLimiter = createMemoryRateLimiter(DEFAULT_AUTH_RATE_LIMIT),
): ExpressRouter {
  const authRouter: ExpressRouter = Router();
  const requireAuth = createRequireAuth(db);
  const limitAuth = createRateLimiter(DEFAULT_AUTH_RATE_LIMIT, authLimiter);

  authRouter.post('/register', limitAuth, async (req, res, next) => {
    try {
      const input = parseWithSchema(RegisterRequestSchema, req.body);
      assertJwtSecretConfigured();
      const email = input.email.toLowerCase();
      const existing = await db.user.findUnique({ where: { email } });
      if (existing) {
        throw new AppError(
          409,
          'CONFLICT',
          'An account with that email already exists',
        );
      }

      let user: Awaited<ReturnType<PrismaClient['user']['create']>>;
      try {
        user = await db.user.create({
          data: {
            email,
            name: input.name,
            passwordHash: await hashPassword(input.password),
            role: 'CUSTOMER',
          },
        });
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          throw new AppError(
            409,
            'CONFLICT',
            'An account with that email already exists',
          );
        }
        throw error;
      }

      const body = AuthResponseSchema.parse({
        token: signAuthToken({
          sub: user.id,
          email: user.email,
          role: user.role,
        }),
        user: serializeUser(user),
      });
      res.status(201).json(body);
    } catch (error) {
      next(error);
    }
  });

  authRouter.post('/demo', limitAuth, async (req, res, next) => {
    try {
      const input = parseWithSchema(DemoLoginRequestSchema, req.body);
      const email =
        input.role === 'AGENT' ? 'alex@resolveai.demo' : 'casey@resolveai.demo';
      const user = await db.user.findUnique({ where: { email } });
      if (!user || user.role !== input.role) {
        throw new AppError(
          404,
          'NOT_FOUND',
          'Demo account is not available. Seed the database and try again.',
        );
      }

      const body = AuthResponseSchema.parse({
        token: signAuthToken({
          sub: user.id,
          email: user.email,
          role: user.role,
        }),
        user: serializeUser(user),
      });
      res.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  authRouter.post('/login', limitAuth, async (req, res, next) => {
    try {
      const input = parseWithSchema(LoginRequestSchema, req.body);
      const user = await db.user.findUnique({
        where: { email: input.email.toLowerCase() },
      });

      if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
        throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
      }

      const body = AuthResponseSchema.parse({
        token: signAuthToken({
          sub: user.id,
          email: user.email,
          role: user.role,
        }),
        user: serializeUser(user),
      });
      res.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  authRouter.get('/me', requireAuth, (req, res, next) => {
    try {
      if (!req.user) {
        throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
      }

      const body = MeResponseSchema.parse({
        user: serializeUser(req.user),
      });
      res.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  return authRouter;
}
