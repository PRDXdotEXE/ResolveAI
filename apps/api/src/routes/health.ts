import { Router, type Router as ExpressRouter } from 'express';
import { HealthResponseSchema, type HealthResponse } from '@resolveai/shared';

export function createHealthRouter(): ExpressRouter {
  const healthRouter: ExpressRouter = Router();

  // Public liveness probe for Render and the keep-alive monitor.
  // Do not touch Prisma, Gemini, or any other external service here.
  healthRouter.get('/health', (_req, res) => {
    const body: HealthResponse = HealthResponseSchema.parse({ status: 'ok' });
    res.status(200).json(body);
  });

  return healthRouter;
}

export const healthRouter = createHealthRouter();
