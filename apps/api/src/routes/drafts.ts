import { Router, type Router as ExpressRouter } from 'express';
import {
  ApproveDraftRequestSchema,
  ApproveDraftResponseSchema,
  DraftListResponseSchema,
  EditAndSendDraftRequestSchema,
  EditAndSendDraftResponseSchema,
  GenerateDraftResponseSchema,
  RejectDraftRequestSchema,
  RejectDraftResponseSchema,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import type { AuthedUser } from '../lib/conversations.js';
import {
  approveDraft,
  editAndSendDraft,
  generateConversationDraft,
  listConversationDrafts,
  rejectDraft,
} from '../lib/drafts.js';
import { AppError } from '../lib/errors.js';
import type { AiRuntime } from '../lib/rag/types.js';
import { enqueueReplyExampleLabeling } from '../lib/learning.js';
import { parseWithSchema } from '../lib/validate.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import type { InboxServer } from '../realtime/emit.js';

export function createDraftsRouter(
  db: PrismaClient,
  ai: AiRuntime,
  getIo?: () => InboxServer | undefined,
): ExpressRouter {
  const draftsRouter: ExpressRouter = Router();
  const requireAuth = createRequireAuth(db);
  const limitDrafts = createRateLimiter(ai.draftRateLimit);

  draftsRouter.use(requireAuth);
  draftsRouter.use(requireRole('AGENT', 'ADMIN'));

  draftsRouter.post(
    '/conversations/:id/draft',
    limitDrafts,
    async (req, res, next) => {
      try {
        const user = requireUser(req.user);
        const draft = await generateConversationDraft(
          db,
          ai,
          user,
          routeParam(req.params.id),
          getIo?.(),
        );
        const body = GenerateDraftResponseSchema.parse({ draft });
        res.status(201).json(body);
      } catch (error) {
        next(error);
      }
    },
  );

  draftsRouter.get('/conversations/:id/drafts', async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      const drafts = await listConversationDrafts(
        db,
        user,
        routeParam(req.params.id),
      );
      const body = DraftListResponseSchema.parse({ drafts });
      res.status(200).json(body);
    } catch (error) {
      next(error);
    }
  });

  draftsRouter.post('/drafts/:id/approve', async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      parseWithSchema(ApproveDraftRequestSchema, req.body ?? {});
      const result = await approveDraft(
        db,
        user,
        routeParam(req.params.id),
        getIo?.(),
      );
      const body = ApproveDraftResponseSchema.parse(result);
      res.status(200).json(body);
      enqueueReplyExampleLabeling(db, ai, body.draft.id);
    } catch (error) {
      next(error);
    }
  });

  draftsRouter.post('/drafts/:id/edit-and-send', async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      const input = parseWithSchema(EditAndSendDraftRequestSchema, req.body);
      const result = await editAndSendDraft(
        db,
        user,
        routeParam(req.params.id),
        input,
        getIo?.(),
      );
      const body = EditAndSendDraftResponseSchema.parse(result);
      res.status(200).json(body);
      enqueueReplyExampleLabeling(db, ai, body.draft.id);
    } catch (error) {
      next(error);
    }
  });

  draftsRouter.post('/drafts/:id/reject', async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      const input = parseWithSchema(RejectDraftRequestSchema, req.body ?? {});
      const draft = await rejectDraft(db, user, routeParam(req.params.id), input);
      const body = RejectDraftResponseSchema.parse({ draft });
      res.status(200).json(body);
      enqueueReplyExampleLabeling(db, ai, body.draft.id);
    } catch (error) {
      next(error);
    }
  });

  return draftsRouter;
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
