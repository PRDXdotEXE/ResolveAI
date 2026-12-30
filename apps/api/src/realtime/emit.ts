import type { Server } from 'socket.io';
import type {
  AiDraft,
  ClientToServerEvents,
  Conversation,
  ConversationUpdatedEvent,
  DraftReadyEvent,
  DraftStaleEvent,
  Message,
  MessageNewEvent,
  MessagesReadReceipt,
  ServerToClientEvents,
  UserRole,
} from '@resolveai/shared';
import {
  AGENTS_ROOM,
  conversationRoom,
  type AuthedUser,
} from '../lib/conversations.js';

export type InboxSocketData = {
  user: AuthedUser;
  token: string;
  typingConversations: Set<string>;
};

export type InboxServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  Record<string, never>,
  InboxSocketData
>;

export function emitMessageNew(
  io: InboxServer | undefined,
  message: Message,
  senderRole: UserRole,
): void {
  if (!io) {
    return;
  }

  const payload: MessageNewEvent = { message };
  const room = conversationRoom(message.conversationId);
  io.to(room).emit('message:new', payload);

  if (senderRole === 'CUSTOMER') {
    io.to(AGENTS_ROOM).except(room).emit('message:new', payload);
  }
}

export function emitReadReceipt(io: InboxServer, receipt: MessagesReadReceipt): void {
  io.to(conversationRoom(receipt.conversationId)).emit(
    'messages:read_receipt',
    receipt,
  );
}

export function emitDraftReady(io: InboxServer | undefined, draft: AiDraft): void {
  if (!io) {
    return;
  }
  const payload: DraftReadyEvent = { draft };
  io.to(AGENTS_ROOM).emit('draft:ready', payload);
}

export function emitConversationUpdated(
  io: InboxServer | undefined,
  conversation: Conversation,
): void {
  if (!io) {
    return;
  }
  const payload: ConversationUpdatedEvent = { conversation };
  io.to(conversationRoom(conversation.id)).emit('conversation:updated', payload);
  io.to(AGENTS_ROOM).emit('conversation:updated', payload);
}

export function emitDraftStale(
  io: InboxServer | undefined,
  conversationId: string,
  drafts: AiDraft[],
): void {
  if (!io || drafts.length === 0) {
    return;
  }
  const payload: DraftStaleEvent = {
    conversationId,
    draftIds: drafts.map((draft) => draft.id),
    drafts,
  };
  io.to(AGENTS_ROOM).emit('draft:stale', payload);
}
