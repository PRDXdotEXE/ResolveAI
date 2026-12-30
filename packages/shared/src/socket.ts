import { z } from 'zod';
import {
  AiDraftSchema,
  ConversationSchema,
  CreateMessageRequestSchema,
  MessageSchema,
} from './schemas.js';

function socketIdString() {
  return z
    .string()
    .refine((value) => !value.includes('\u0000'), {
      message: 'Must not contain null bytes',
    })
    .trim()
    .min(1);
}

export const SOCKET_EVENTS = {
  conversationJoin: 'conversation:join',
  conversationLeave: 'conversation:leave',
  messageSend: 'message:send',
  messageNew: 'message:new',
  typingStart: 'typing:start',
  typingStop: 'typing:stop',
  messagesRead: 'messages:read',
  messagesReadReceipt: 'messages:read_receipt',
  conversationSync: 'conversation:sync',
  conversationUpdated: 'conversation:updated',
  draftReady: 'draft:ready',
  draftStale: 'draft:stale',
} as const;

export const SocketErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
});
export type SocketError = z.infer<typeof SocketErrorSchema>;

export const ConversationJoinPayloadSchema = z.object({
  conversationId: socketIdString(),
});
export type ConversationJoinPayload = z.infer<typeof ConversationJoinPayloadSchema>;

export const ConversationLeavePayloadSchema = ConversationJoinPayloadSchema;
export type ConversationLeavePayload = ConversationJoinPayload;

export const MessageSendPayloadSchema = CreateMessageRequestSchema.extend({
  conversationId: socketIdString(),
});
export type MessageSendPayload = z.infer<typeof MessageSendPayloadSchema>;

export const MessageNewEventSchema = z.object({
  message: MessageSchema,
});
export type MessageNewEvent = z.infer<typeof MessageNewEventSchema>;

export const TypingPayloadSchema = z.object({
  conversationId: socketIdString(),
});
export type TypingPayload = z.infer<typeof TypingPayloadSchema>;

export const TypingEventSchema = z.object({
  conversationId: z.string(),
  userId: z.string(),
  name: z.string(),
});
export type TypingEvent = z.infer<typeof TypingEventSchema>;

export const MessagesReadPayloadSchema = z.object({
  conversationId: socketIdString(),
  upToMessageId: socketIdString(),
});
export type MessagesReadPayload = z.infer<typeof MessagesReadPayloadSchema>;

export const MessagesReadReceiptSchema = z.object({
  conversationId: z.string(),
  readerId: z.string(),
  upToMessageId: z.string(),
  readAt: z.string(),
  messageIds: z.array(z.string()),
});
export type MessagesReadReceipt = z.infer<typeof MessagesReadReceiptSchema>;

export const ConversationSyncPayloadSchema = z.object({
  conversationId: socketIdString(),
  lastSeenMessageId: socketIdString(),
});
export type ConversationSyncPayload = z.infer<typeof ConversationSyncPayloadSchema>;

export const ConversationJoinAckSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true) }),
  z.object({ ok: z.literal(false), error: SocketErrorSchema }),
]);
export type ConversationJoinAck = z.infer<typeof ConversationJoinAckSchema>;

export const ConversationLeaveAckSchema = ConversationJoinAckSchema;
export type ConversationLeaveAck = ConversationJoinAck;

export const MessageSendAckSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), message: MessageSchema }),
  z.object({ ok: z.literal(false), error: SocketErrorSchema }),
]);
export type MessageSendAck = z.infer<typeof MessageSendAckSchema>;

export const ConversationSyncAckSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), messages: z.array(MessageSchema) }),
  z.object({ ok: z.literal(false), error: SocketErrorSchema }),
]);
export type ConversationSyncAck = z.infer<typeof ConversationSyncAckSchema>;

export const DraftReadyEventSchema = z.object({
  draft: AiDraftSchema,
});
export type DraftReadyEvent = z.infer<typeof DraftReadyEventSchema>;

export const DraftStaleEventSchema = z.object({
  conversationId: z.string(),
  draftIds: z.array(z.string()),
  drafts: z.array(AiDraftSchema),
});
export type DraftStaleEvent = z.infer<typeof DraftStaleEventSchema>;

export const ConversationUpdatedEventSchema = z.object({
  conversation: ConversationSchema,
});
export type ConversationUpdatedEvent = z.infer<
  typeof ConversationUpdatedEventSchema
>;

export const MessagesReadAckSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), receipt: MessagesReadReceiptSchema }),
  z.object({ ok: z.literal(false), error: SocketErrorSchema }),
]);
export type MessagesReadAck = z.infer<typeof MessagesReadAckSchema>;

export type SocketAck<T> = (response: T) => void;

export interface ClientToServerEvents {
  'conversation:join': (
    payload: ConversationJoinPayload,
    ack?: SocketAck<ConversationJoinAck>,
  ) => void;
  'conversation:leave': (
    payload: ConversationLeavePayload,
    ack?: SocketAck<ConversationLeaveAck>,
  ) => void;
  'message:send': (
    payload: MessageSendPayload,
    ack?: SocketAck<MessageSendAck>,
  ) => void;
  'typing:start': (payload: TypingPayload) => void;
  'typing:stop': (payload: TypingPayload) => void;
  'messages:read': (
    payload: MessagesReadPayload,
    ack?: SocketAck<MessagesReadAck>,
  ) => void;
  'conversation:sync': (
    payload: ConversationSyncPayload,
    ack?: SocketAck<ConversationSyncAck>,
  ) => void;
}

export interface ServerToClientEvents {
  'message:new': (payload: MessageNewEvent) => void;
  'typing:start': (payload: TypingEvent) => void;
  'typing:stop': (payload: TypingEvent) => void;
  'messages:read_receipt': (payload: MessagesReadReceipt) => void;
  'draft:ready': (payload: DraftReadyEvent) => void;
  'draft:stale': (payload: DraftStaleEvent) => void;
  'conversation:updated': (payload: ConversationUpdatedEvent) => void;
}
