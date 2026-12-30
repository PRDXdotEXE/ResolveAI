import { Router, type Router as ExpressRouter } from 'express';
import {
  LearningInsightsQuerySchema,
  LearningInsightsResponseSchema,
  ReplyExampleListQuerySchema,
  ReplyExampleListResponseSchema,
  UpdateReplyExampleRequestSchema,
  UpdateReplyExampleResponseSchema,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { listReplyExamples, updateReplyExample } from '../lib/learning.js';
import { getLearningInsights } from '../lib/learningInsights.js';
import { parseWithSchema } from '../lib/validate.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';

export function createLearningRouter(db: PrismaClient): ExpressRouter {
  const learningRouter: ExpressRouter = Router();
  const requireAuth = createRequireAuth(db);

  learningRouter.use(requireAuth);

  learningRouter.get(
    '/insights',
    requireRole('AGENT', 'ADMIN'),
    async (req, res, next) => {
      try {
        const query = parseWithSchema(LearningInsightsQuerySchema, req.query);
        const body = LearningInsightsResponseSchema.parse({
          insights: await getLearningInsights(db, query.range),
        });
        res.status(200).json(body);
      } catch (error) {
        next(error);
      }
    },
  );

  learningRouter.get(
    '/examples',
    requireRole('AGENT', 'ADMIN'),
    async (req, res, next) => {
      try {
        const query = parseWithSchema(ReplyExampleListQuerySchema, req.query);
        const body = ReplyExampleListResponseSchema.parse(
          await listReplyExamples(db, query),
        );
        res.status(200).json(body);
      } catch (error) {
        next(error);
      }
    },
  );

  learningRouter.patch(
    '/examples/:id',
    requireRole('ADMIN'),
    async (req, res, next) => {
      try {
        const input = parseWithSchema(UpdateReplyExampleRequestSchema, req.body);
        const example = await updateReplyExample(
          db,
          routeParam(req.params.id),
          input,
        );
        const body = UpdateReplyExampleResponseSchema.parse({ example });
        res.status(200).json(body);
      } catch (error) {
        next(error);
      }
    },
  );

  return learningRouter;
}

function routeParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}
