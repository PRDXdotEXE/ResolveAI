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

export function createApp(
  db: PrismaClient = prisma,
  getIo?: () => InboxServer | undefined,
  ai: AiRuntime = createDefaultAiRuntime(),
): Express {
  const app = express();

  app.use(
    cors({
      origin: readWebOrigins(),
    }),
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(createHealthRouter(db));
  app.use('/api/auth', createAuthRouter(db));
  app.use('/api/conversations', createConversationsRouter(db, getIo));
  app.use('/api/kb', createKbRouter(db, ai));
  app.use('/api/evals', createEvalsRouter(db, ai));
  app.use('/api', createDraftsRouter(db, ai, getIo));
  app.use('/api/learning', createLearningRouter(db));
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
