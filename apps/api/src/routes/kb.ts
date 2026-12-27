import { Router, type Router as ExpressRouter } from 'express';
import {
  CreateKbDocumentRequestSchema,
  CreateKbDocumentResponseSchema,
  KbDocumentListResponseSchema,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { createKbDocument, deleteKbDocument, listKbDocuments } from '../lib/kb.js';
import type { AiRuntime } from '../lib/rag/types.js';
import { parseWithSchema } from '../lib/validate.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export function createKbRouter(db: PrismaClient, ai: AiRuntime): ExpressRouter {
  const kbRouter: ExpressRouter = Router();
  const requireAuth = createRequireAuth(db);
  const limitKbWrites = createRateLimiter(ai.kbRateLimit);

  kbRouter.use(requireAuth);
  kbRouter.use(requireRole('AGENT', 'ADMIN'));

  kbRouter.post('/documents', limitKbWrites, async (req, res, next) => {
    try {
      const input = parseWithSchema(CreateKbDocumentRequestSchema, req.body);
      const document = await createKbDocument(db, ai, input);
      const body = CreateKbDocumentResponseSchema.parse({ document });
      res.status(201).json(body);
    } catch (error) {
      next(error);
    }
  });

  kbRouter.get('/documents', async (_req, res, next) => {
    try {
      const documents = await listKbDocuments(db);
      const body = KbDocumentListResponseSchema.parse({ documents });
      res.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  kbRouter.delete('/documents/:id', async (req, res, next) => {
    try {
      const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
      await deleteKbDocument(db, id);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return kbRouter;
}
