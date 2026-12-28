import { Router, type Router as ExpressRouter } from 'express';
import {
  CreateEvalCaseRequestSchema,
  CreateEvalCaseResponseSchema,
  CreateEvalRunRequestSchema,
  CreateEvalRunResponseSchema,
  EvalCaseListResponseSchema,
  EvalRunDetailResponseSchema,
  EvalRunListResponseSchema,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { AuthedUser } from '../lib/conversations.js';
import { AppError } from '../lib/errors.js';
import {
  createEvalCase,
  deleteEvalCase,
  executeEvalRun,
  getEvalRun,
  listEvalCases,
  listEvalRuns,
} from '../lib/evals.js';
import type { AiRuntime } from '../lib/rag/types.js';
import { parseWithSchema } from '../lib/validate.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export function createEvalsRouter(db: PrismaClient, ai: AiRuntime): ExpressRouter {
  const evalsRouter: ExpressRouter = Router();
  const requireAuth = createRequireAuth(db);
  const limitEvalRuns = createRateLimiter(ai.evalRateLimit);

  evalsRouter.use(requireAuth);
  evalsRouter.use(requireRole('AGENT', 'ADMIN'));

  evalsRouter.get('/cases', async (_req, res, next) => {
    try {
      const cases = await listEvalCases(db);
      const body = EvalCaseListResponseSchema.parse({ cases });
      res.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  evalsRouter.post('/cases', async (req, res, next) => {
    try {
      const input = parseWithSchema(CreateEvalCaseRequestSchema, req.body);
      const created = await createEvalCase(db, input);
      const body = CreateEvalCaseResponseSchema.parse({ case: created });
      res.status(201).json(body);
    } catch (error) {
      next(error);
    }
  });

  evalsRouter.delete('/cases/:id', async (req, res, next) => {
    try {
      await deleteEvalCase(db, routeParam(req.params.id));
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  evalsRouter.get('/runs', async (_req, res, next) => {
    try {
      const runs = await listEvalRuns(db);
      const body = EvalRunListResponseSchema.parse({ runs });
      res.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  evalsRouter.get('/runs/:id', async (req, res, next) => {
    try {
      const run = await getEvalRun(db, routeParam(req.params.id));
      const body = EvalRunDetailResponseSchema.parse({ run });
      res.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  evalsRouter.post('/runs', limitEvalRuns, async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      const input = parseWithSchema(CreateEvalRunRequestSchema, req.body ?? {});
      const run = await executeEvalRun(db, ai, user, input);
      const body = CreateEvalRunResponseSchema.parse({ run });
      res.status(201).json(body);
    } catch (error) {
      next(error);
    }
  });

  return evalsRouter;
}

function routeParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function requireUser(user: Express.Request['user']): AuthedUser {
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  return user;
}
