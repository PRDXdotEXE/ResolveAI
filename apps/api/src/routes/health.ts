import { Router, type Router as ExpressRouter } from 'express';
import { HealthResponseSchema, type HealthResponse } from '@resolveai/shared';

export const healthRouter: ExpressRouter = Router();

healthRouter.get('/health', (_req, res) => {
  // Starter response so the API, tests, and CI can run before the database
  // check exists.
  //
  // TODO(pratik): wire up the real health check in Cursor:
  // 1. Import `prisma` from `../lib/prisma.js`.
  // 2. Run a cheap query such as `await prisma.$queryRaw`SELECT 1``.
  //    Set `db` to `"up"` on success and `"down"` if the query throws.
  // 3. Check that pgvector is installed, for example:
  //    `SELECT extname FROM pg_extension WHERE extname = 'vector'`.
  //    Set `pgvector` to true only when that row exists.
  // 4. Keep returning a payload that matches HealthResponseSchema.
  const body: HealthResponse = {
    status: 'ok',
    db: 'not_checked',
    pgvector: false,
  };

  res.json(HealthResponseSchema.parse(body));
});
