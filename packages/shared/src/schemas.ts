import { z } from 'zod';

const NUL_BYTE = '\u0000';
const MAX_PASSWORD_BYTES = 72;

function utf8ByteLength(value: string): number {
  const Encoder = (
    globalThis as typeof globalThis & {
      TextEncoder: new () => { encode(input: string): { length: number } };
    }
  ).TextEncoder;
  return new Encoder().encode(value).length;
}

function hasNoNulBytes(value: string): boolean {
  return !value.includes(NUL_BYTE);
}

function userFacingString() {
  return z.string().refine(hasNoNulBytes, {
    message: 'Must not contain null bytes',
  });
}

function passwordString(minLength: number) {
  return userFacingString()
    .min(minLength)
    .refine((value) => utf8ByteLength(value) <= MAX_PASSWORD_BYTES, {
      message: `Password must be at most ${MAX_PASSWORD_BYTES} UTF-8 bytes`,
    });
}

/** Health payload returned by GET /health. */
export const HealthOkResponseSchema = z.object({
  status: z.literal('ok'),
  db: z.literal('up'),
  pgvector: z.boolean(),
});

export const HealthErrorResponseSchema = z.object({
  status: z.literal('error'),
  db: z.literal('down'),
  pgvector: z.literal(false),
});

export const HealthResponseSchema = z.union([
  HealthOkResponseSchema,
  HealthErrorResponseSchema,
]);

export type HealthOkResponse = z.infer<typeof HealthOkResponseSchema>;
export type HealthErrorResponse = z.infer<typeof HealthErrorResponseSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const UserRoleSchema = z.enum(['CUSTOMER', 'AGENT', 'ADMIN']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const PublicUserSchema = z.object({
  id: z.string(),
  email: z.string().email(),
  name: z.string(),
  role: UserRoleSchema,
  createdAt: z.string(),
});
export type PublicUser = z.infer<typeof PublicUserSchema>;

export const RegisterRequestSchema = z.object({
  email: userFacingString().email(),
  password: passwordString(8),
  name: userFacingString().trim().min(1).max(100),
});
export type RegisterRequest = z.infer<typeof RegisterRequestSchema>;

export const LoginRequestSchema = z.object({
  email: userFacingString().email(),
  password: passwordString(1),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const AuthResponseSchema = z.object({
  token: z.string(),
  user: PublicUserSchema,
});
export type AuthResponse = z.infer<typeof AuthResponseSchema>;

export const MeResponseSchema = z.object({
  user: PublicUserSchema,
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const PaginationQuerySchema = z.object({
  cursor: userFacingString().trim().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof PaginationQuerySchema>;

export const PaginationMetaSchema = z.object({
  nextCursor: z.string().nullable(),
});
export type PaginationMeta = z.infer<typeof PaginationMetaSchema>;

export const ConversationStatusSchema = z.enum(['OPEN', 'RESOLVED']);
export type ConversationStatus = z.infer<typeof ConversationStatusSchema>;

export const ConversationSchema = z.object({
  id: z.string(),
  customerId: z.string(),
  assignedAgentId: z.string().nullable(),
  subject: z.string(),
  status: ConversationStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Conversation = z.infer<typeof ConversationSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  senderId: z.string(),
  body: z.string(),
  clientMessageId: z.string(),
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
export type Message = z.infer<typeof MessageSchema>;

export const CreateMessageRequestSchema = z.object({
  body: userFacingString().trim().min(1).max(10_000),
  clientMessageId: userFacingString().trim().min(1).max(100),
});
export type CreateMessageRequest = z.infer<typeof CreateMessageRequestSchema>;

export const CreateConversationRequestSchema = z.object({
  subject: userFacingString().trim().min(1).max(200),
  initialMessage: CreateMessageRequestSchema.optional(),
});
export type CreateConversationRequest = z.infer<typeof CreateConversationRequestSchema>;

export const ListConversationsQuerySchema = PaginationQuerySchema.extend({
  status: ConversationStatusSchema.optional(),
});
export type ListConversationsQuery = z.infer<typeof ListConversationsQuerySchema>;

export const ConversationListResponseSchema = z.object({
  conversations: z.array(ConversationSchema),
  nextCursor: z.string().nullable(),
});
export type ConversationListResponse = z.infer<typeof ConversationListResponseSchema>;

export const ConversationDetailQuerySchema = PaginationQuerySchema.extend({
  after: userFacingString().trim().min(1).optional(),
});
export type ConversationDetailQuery = z.infer<typeof ConversationDetailQuerySchema>;

export const ConversationDetailResponseSchema = z.object({
  conversation: ConversationSchema,
  messages: z.array(MessageSchema),
  nextCursor: z.string().nullable(),
});
export type ConversationDetailResponse = z.infer<
  typeof ConversationDetailResponseSchema
>;

export const CreateConversationResponseSchema = z.object({
  conversation: ConversationSchema,
  message: MessageSchema.nullable(),
});
export type CreateConversationResponse = z.infer<
  typeof CreateConversationResponseSchema
>;

export const CreateMessageResponseSchema = z.object({
  message: MessageSchema,
});
export type CreateMessageResponse = z.infer<typeof CreateMessageResponseSchema>;

export const UpdateConversationStatusRequestSchema = z.object({
  status: ConversationStatusSchema,
});
export type UpdateConversationStatusRequest = z.infer<
  typeof UpdateConversationStatusRequestSchema
>;

export const UpdateConversationStatusResponseSchema = z.object({
  conversation: ConversationSchema,
});
export type UpdateConversationStatusResponse = z.infer<
  typeof UpdateConversationStatusResponseSchema
>;

export const AiDraftStatusSchema = z.enum([
  'PENDING',
  'APPROVED',
  'EDITED',
  'REJECTED',
  'STALE',
]);
export type AiDraftStatus = z.infer<typeof AiDraftStatusSchema>;

export const AiDraftSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  triggerMessageId: z.string(),
  draftText: z.string(),
  citations: z.unknown(),
  grounded: z.boolean(),
  refusalReason: z.string().nullable(),
  status: AiDraftStatusSchema,
  finalText: z.string().nullable(),
  latencyMs: z.number().int().nullable(),
  tokenCost: z.number().nullable(),
  reviewedById: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type AiDraft = z.infer<typeof AiDraftSchema>;

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;
