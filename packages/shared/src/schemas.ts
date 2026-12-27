import { z } from 'zod';

/** Starter health payload returned by GET /health. */
export const HealthResponseSchema = z.object({
  status: z.literal('ok'),
  db: z.enum(['not_checked', 'up', 'down']),
  pgvector: z.boolean(),
});

export type HealthResponse = z.infer<typeof HealthResponseSchema>;

/**
 * Placeholder domain schemas.
 * TODO(pratik): tighten these once conversations, messages, and AI drafts exist.
 */
export const RoleSchema = z.enum(['customer', 'agent', 'system', 'assistant']);

export type Role = z.infer<typeof RoleSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  role: RoleSchema,
  body: z.string(),
  createdAt: z.string(),
});

export type Message = z.infer<typeof MessageSchema>;

export const AiDraftSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  body: z.string(),
  status: z.enum(['pending', 'approved', 'rejected']),
});

export type AiDraft = z.infer<typeof AiDraftSchema>;
