import { Router, type Router as ExpressRouter } from 'express';
import {
  ConversationDetailQuerySchema,
  ConversationDetailResponseSchema,
  ConversationListResponseSchema,
  CreateConversationRequestSchema,
  CreateConversationResponseSchema,
  CreateMessageResponseSchema,
  ListConversationsQuerySchema,
  UpdateConversationStatusRequestSchema,
  UpdateConversationStatusResponseSchema,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import {
  loadConversationForUser,
  withLockedConversation,
  type AuthedUser,
} from '../lib/conversations.js';
import { AppError } from '../lib/errors.js';
import {
  createConversationMessage,
  hasPrismaCode,
  listMessagesAfter,
} from '../lib/messages.js';
import { serializeConversation, serializeMessage } from '../lib/serialize.js';
import { markPendingDraftsStale } from '../lib/staleDrafts.js';
import { parseWithSchema } from '../lib/validate.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';
import {
  emitConversationUpdated,
  emitMessageNew,
  type InboxServer,
} from '../realtime/emit.js';
import {
  consumeRateLimit,
  createMemoryRateLimiter,
  DEFAULT_MESSAGE_RATE_LIMIT,
  rateLimitKey,
  sendRateLimited,
  type MemoryRateLimiter,
} from '../middleware/rateLimit.js';

export function createConversationsRouter(
  db: PrismaClient,
  getIo?: () => InboxServer | undefined,
  messageLimiter: MemoryRateLimiter = createMemoryRateLimiter(DEFAULT_MESSAGE_RATE_LIMIT),
): ExpressRouter {
  const conversationsRouter: ExpressRouter = Router();
  const requireAuth = createRequireAuth(db);

  conversationsRouter.use(requireAuth);

  conversationsRouter.post('/', requireRole('CUSTOMER'), async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      const input = parseWithSchema(CreateConversationRequestSchema, req.body);
      if (input.initialMessage) {
        const decision = consumeRateLimit(
          messageLimiter,
          rateLimitKey(user.id, req.ip),
        );
        if (!decision.ok) {
          sendRateLimited(res, decision.retryAfterSec);
          return;
        }
      }

      const conversation = await db.conversation.create({
        data: {
          customerId: user.id,
          subject: input.subject,
          status: 'OPEN',
          ...(input.initialMessage
            ? {
                messages: {
                  create: {
                    senderId: user.id,
                    body: input.initialMessage.body,
                    clientMessageId: input.initialMessage.clientMessageId,
                  },
                },
              }
            : {}),
        },
        include: {
          messages: {
            orderBy: { createdAt: 'asc' },
            take: 1,
          },
        },
      });

      const initialMessage = conversation.messages[0]
        ? serializeMessage(conversation.messages[0])
        : null;
      if (initialMessage) {
        emitMessageNew(getIo?.(), initialMessage, user.role);
        await markPendingDraftsStale(db, conversation.id, getIo?.());
      }

      const body = CreateConversationResponseSchema.parse({
        conversation: serializeConversation(conversation),
        message: initialMessage,
      });
      res.status(201).json(body);
    } catch (error) {
      next(error);
    }
  });

  conversationsRouter.get('/', async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      const query = parseWithSchema(ListConversationsQuerySchema, req.query);
      const where = {
        ...(user.role === 'CUSTOMER' ? { customerId: user.id } : {}),
        ...(query.status ? { status: query.status } : {}),
      };

      const cursorFilter = query.cursor
        ? await conversationCursorFilter(db, user, query.cursor)
        : undefined;

      const rows = await db.conversation.findMany({
        where: cursorFilter ? { AND: [where, cursorFilter] } : where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
      });

      const hasMore = rows.length > query.limit;
      const conversations = hasMore ? rows.slice(0, query.limit) : rows;
      const last = conversations[conversations.length - 1];

      const body = ConversationListResponseSchema.parse({
        conversations: conversations.map(serializeConversation),
        nextCursor: hasMore && last ? last.id : null,
      });
      res.status(200).json(body);
    } catch (error) {
      next(mapPrismaCursorError(error));
    }
  });

  conversationsRouter.get('/:id', async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      const query = parseWithSchema(ConversationDetailQuerySchema, req.query);
      const conversation = await loadConversationForUser(
        db,
        routeParam(req.params.id),
        user,
      );

      if (query.after) {
        const messages = await listMessagesAfter(db, conversation.id, query.after);
        const body = ConversationDetailResponseSchema.parse({
          conversation: serializeConversation(conversation),
          messages,
          nextCursor: null,
        });
        res.status(200).json(body);
        return;
      }

      const cursorFilter = query.cursor
        ? await messageCursorFilter(db, conversation.id, query.cursor)
        : undefined;

      const rows = await db.message.findMany({
        where: cursorFilter
          ? { AND: [{ conversationId: conversation.id }, cursorFilter] }
          : { conversationId: conversation.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: query.limit + 1,
      });

      const hasMore = rows.length > query.limit;
      const messages = hasMore ? rows.slice(0, query.limit) : rows;
      const last = messages[messages.length - 1];

      const body = ConversationDetailResponseSchema.parse({
        conversation: serializeConversation(conversation),
        messages: messages.map(serializeMessage),
        nextCursor: hasMore && last ? last.id : null,
      });
      res.status(200).json(body);
    } catch (error) {
      next(mapPrismaCursorError(error));
    }
  });

  conversationsRouter.post('/:id/messages', async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      const decision = consumeRateLimit(
        messageLimiter,
        rateLimitKey(user.id, req.ip),
      );
      if (!decision.ok) {
        sendRateLimited(res, decision.retryAfterSec);
        return;
      }
      const result = await createConversationMessage(
        db,
        user,
        routeParam(req.params.id) ?? '',
        req.body,
        getIo?.(),
      );

      if (result.created) {
        emitMessageNew(getIo?.(), result.message, result.senderRole);
      }

      const body = CreateMessageResponseSchema.parse({
        message: result.message,
      });
      res.status(result.created ? 201 : 200).json(body);
    } catch (error) {
      next(error);
    }
  });

  conversationsRouter.patch(
    '/:id/status',
    requireRole('AGENT', 'ADMIN'),
    async (req, res, next) => {
      try {
        const user = requireUser(req.user);
        const input = parseWithSchema(UpdateConversationStatusRequestSchema, req.body);
        const conversation = await loadConversationForUser(
          db,
          routeParam(req.params.id),
          user,
        );

        const updated = await withLockedConversation(
          db,
          conversation.id,
          (tx) =>
            tx.conversation.update({
              where: { id: conversation.id },
              data: { status: input.status },
            }),
        );

        const serialized = serializeConversation(updated);
        emitConversationUpdated(getIo?.(), serialized);

        const body = UpdateConversationStatusResponseSchema.parse({
          conversation: serialized,
        });
        res.status(200).json(body);
      } catch (error) {
        next(error);
      }
    },
  );

  return conversationsRouter;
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

function mapPrismaCursorError(error: unknown): unknown {
  if (hasPrismaCode(error, 'P2025') || hasPrismaCode(error, 'P2016')) {
    return new AppError(400, 'VALIDATION_ERROR', 'Invalid pagination cursor');
  }
  return error;
}

function invalidCursorError(): AppError {
  return new AppError(400, 'VALIDATION_ERROR', 'Invalid pagination cursor');
}

async function conversationCursorFilter(
  db: PrismaClient,
  user: AuthedUser,
  cursor: string,
) {
  const cursorRow = await db.conversation.findUnique({ where: { id: cursor } });
  if (!cursorRow) {
    throw invalidCursorError();
  }
  if (user.role === 'CUSTOMER' && cursorRow.customerId !== user.id) {
    throw invalidCursorError();
  }

  return {
    OR: [
      { createdAt: { lt: cursorRow.createdAt } },
      { createdAt: cursorRow.createdAt, id: { lt: cursorRow.id } },
    ],
  };
}

async function messageCursorFilter(
  db: PrismaClient,
  conversationId: string,
  cursor: string,
) {
  const cursorRow = await db.message.findUnique({ where: { id: cursor } });
  if (!cursorRow || cursorRow.conversationId !== conversationId) {
    throw invalidCursorError();
  }

  return {
    OR: [
      { createdAt: { gt: cursorRow.createdAt } },
      { createdAt: cursorRow.createdAt, id: { gt: cursorRow.id } },
    ],
  };
}
