import { Router, type Router as ExpressRouter } from 'express';
import {
  ConversationDetailResponseSchema,
  ConversationListResponseSchema,
  CreateConversationRequestSchema,
  CreateConversationResponseSchema,
  CreateMessageRequestSchema,
  CreateMessageResponseSchema,
  ListConversationsQuerySchema,
  PaginationQuerySchema,
  UpdateConversationStatusRequestSchema,
  UpdateConversationStatusResponseSchema,
} from '@resolveai/shared';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { AppError } from '../lib/errors.js';
import { serializeConversation, serializeMessage } from '../lib/serialize.js';
import { parseWithSchema } from '../lib/validate.js';
import { createRequireAuth } from '../middleware/requireAuth.js';
import { requireRole } from '../middleware/requireRole.js';

type AuthedUser = NonNullable<Express.Request['user']>;

export function createConversationsRouter(db: PrismaClient): ExpressRouter {
  const conversationsRouter: ExpressRouter = Router();
  const requireAuth = createRequireAuth(db);

  conversationsRouter.use(requireAuth);

  conversationsRouter.post('/', requireRole('CUSTOMER'), async (req, res, next) => {
    try {
      const user = requireUser(req.user);
      const input = parseWithSchema(CreateConversationRequestSchema, req.body);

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

      const body = CreateConversationResponseSchema.parse({
        conversation: serializeConversation(conversation),
        message: conversation.messages[0]
          ? serializeMessage(conversation.messages[0])
          : null,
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

      const rows = await db.conversation.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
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
      const query = parseWithSchema(PaginationQuerySchema, req.query);
      const conversation = await loadConversationForUser(
        db,
        routeParam(req.params.id),
        user,
      );

      const rows = await db.message.findMany({
        where: { conversationId: conversation.id },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: query.limit + 1,
        ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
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
      const input = parseWithSchema(CreateMessageRequestSchema, req.body);
      const conversation = await loadConversationForUser(
        db,
        routeParam(req.params.id),
        user,
      );

      const existing = await db.message.findUnique({
        where: {
          conversationId_clientMessageId: {
            conversationId: conversation.id,
            clientMessageId: input.clientMessageId,
          },
        },
      });

      if (existing) {
        const body = CreateMessageResponseSchema.parse({
          message: serializeMessage(existing),
        });
        res.status(200).json(body);
        return;
      }

      try {
        const message = await db.message.create({
          data: {
            conversationId: conversation.id,
            senderId: user.id,
            body: input.body,
            clientMessageId: input.clientMessageId,
          },
        });

        await db.conversation.update({
          where: { id: conversation.id },
          data: { updatedAt: new Date() },
        });

        const body = CreateMessageResponseSchema.parse({
          message: serializeMessage(message),
        });
        res.status(201).json(body);
      } catch (error) {
        if (isUniqueConstraintError(error)) {
          const raced = await db.message.findUnique({
            where: {
              conversationId_clientMessageId: {
                conversationId: conversation.id,
                clientMessageId: input.clientMessageId,
              },
            },
          });
          if (raced) {
            const body = CreateMessageResponseSchema.parse({
              message: serializeMessage(raced),
            });
            res.status(200).json(body);
            return;
          }
        }
        throw error;
      }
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

        const updated = await db.conversation.update({
          where: { id: conversation.id },
          data: { status: input.status },
        });

        const body = UpdateConversationStatusResponseSchema.parse({
          conversation: serializeConversation(updated),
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

async function loadConversationForUser(
  db: PrismaClient,
  conversationId: string | undefined,
  user: AuthedUser,
) {
  if (!conversationId) {
    throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  }

  const conversation = await db.conversation.findUnique({
    where: { id: conversationId },
  });

  if (!conversation) {
    throw new AppError(404, 'NOT_FOUND', 'Conversation not found');
  }

  if (user.role === 'CUSTOMER' && conversation.customerId !== user.id) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have access to this conversation');
  }

  return conversation;
}

function isUniqueConstraintError(error: unknown): boolean {
  return hasPrismaCode(error, 'P2002');
}

function mapPrismaCursorError(error: unknown): unknown {
  if (hasPrismaCode(error, 'P2025') || hasPrismaCode(error, 'P2016')) {
    return new AppError(400, 'VALIDATION_ERROR', 'Invalid pagination cursor');
  }
  return error;
}

function hasPrismaCode(error: unknown, code: string): boolean {
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return error.code === code;
  }
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === code
  );
}
