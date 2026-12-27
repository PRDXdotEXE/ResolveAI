import { Router, type Router as ExpressRouter } from 'express';
import {
  HealthErrorResponseSchema,
  HealthOkResponseSchema,
  type HealthResponse,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { prisma } from '../lib/prisma.js';

export function createHealthRouter(db: PrismaClient = prisma): ExpressRouter {
  const healthRouter: ExpressRouter = Router();

  healthRouter.get('/health', async (_req, res) => {
    try {
      await db.$queryRaw`SELECT 1`;
      const extensions = await db.$queryRaw<Array<{ extname: string }>>`
        SELECT extname FROM pg_extension WHERE extname = 'vector'
      `;
      const body: HealthResponse = HealthOkResponseSchema.parse({
        status: 'ok',
        db: 'up',
        pgvector: extensions.some((row) => row.extname === 'vector'),
      });
      res.status(200).json(body);
    } catch {
      const body: HealthResponse = HealthErrorResponseSchema.parse({
        status: 'error',
        db: 'down',
        pgvector: false,
      });
      res.status(503).json(body);
    }
  });

  return healthRouter;
}

export const healthRouter = createHealthRouter();
