import { createServer, type Server as HttpServer } from 'node:http';
import type { Express } from 'express';
import type { PrismaClient } from './generated/prisma/client.js';
import { prisma } from './lib/prisma.js';
import { createDefaultAiRuntime } from './lib/rag/runtime.js';
import { readWebOrigins } from './lib/webOrigins.js';
import type { AiRuntime } from './lib/rag/types.js';
import { createApp } from './app.js';
import type { InboxServer } from './realtime/emit.js';
import { attachSocketServer, createInboxServer } from './realtime/socket.js';
import {
  createAppRateLimiters,
  readRateLimitSettings,
  type RateLimitSettings,
} from './middleware/rateLimit.js';

export type RealtimeServer = {
  app: Express;
  httpServer: HttpServer;
  io: InboxServer;
};

export function createRealtimeServer(
  db: PrismaClient = prisma,
  ai: AiRuntime = createDefaultAiRuntime(),
  rateLimits?: Partial<RateLimitSettings>,
): RealtimeServer {
  const ioHolder: { current?: InboxServer } = {};
  const runtime = ai ?? createDefaultAiRuntime();
  const limiters = createAppRateLimiters(readRateLimitSettings(rateLimits));
  const app = createApp(db, () => ioHolder.current, runtime, { limiters });
  const httpServer = createServer(app);
  const io = createInboxServer(
    httpServer,
    readWebOrigins(),
  );
  ioHolder.current = io;
  attachSocketServer(io, db, limiters.message);
  return { app, httpServer, io };
}
