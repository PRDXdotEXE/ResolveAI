import cors from 'cors';
import express, { type Express } from 'express';
import type { PrismaClient } from './generated/prisma/client.js';
import { prisma } from './lib/prisma.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import type { InboxServer } from './realtime/emit.js';
import { createDefaultAiRuntime } from './lib/rag/runtime.js';
import type { AiRuntime } from './lib/rag/types.js';
import { createAuthRouter } from './routes/auth.js';
import { createConversationsRouter } from './routes/conversations.js';
import { createDraftsRouter } from './routes/drafts.js';
import { createEvalsRouter } from './routes/evals.js';
import { readWebOrigins } from './lib/webOrigins.js';
import { createHealthRouter } from './routes/health.js';
import { createKbRouter } from './routes/kb.js';
import { createLearningRouter } from './routes/learning.js';
import {
  createAppRateLimiters,
  isTrustedProxyAddress,
  type AppRateLimiters,
  type RateLimitSettings,
  readRateLimitSettings,
} from './middleware/rateLimit.js';

export type CreateAppOptions = {
  limiters?: AppRateLimiters;
  rateLimits?: Partial<RateLimitSettings>;
};

export function createApp(
  db: PrismaClient = prisma,
  getIo?: () => InboxServer | undefined,
  ai: AiRuntime = createDefaultAiRuntime(),
  options: CreateAppOptions = {},
): Express {
  const app = express();
  const runtime = ai ?? createDefaultAiRuntime();
  const limiters =
    options.limiters ?? createAppRateLimiters(readRateLimitSettings(options.rateLimits));

  // Honor X-Forwarded-For only when the direct peer is a local or private
  // proxy hop (Render). A public client that hits the origin cannot rotate
  // the rate-limit key by spoofing the header.
  app.set('trust proxy', (address: string) => isTrustedProxyAddress(address));
  app.use(
    cors({
      origin: readWebOrigins(),
    }),
  );
  // Liveness must stay ahead of JSON parsing, auth, and route rate limits.
  app.use(createHealthRouter());
  app.use(express.json({ limit: '1mb' }));
  app.use('/api/auth', createAuthRouter(db, limiters.auth));
  app.use('/api/conversations', createConversationsRouter(db, getIo, limiters.message));
  app.use('/api/kb', createKbRouter(db, runtime));
  app.use('/api/evals', createEvalsRouter(db, runtime));
  app.use('/api', createDraftsRouter(db, runtime, getIo));
  app.use('/api/learning', createLearningRouter(db));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
