import type { Server } from 'socket.io';
import type {
  ClientToServerEvents,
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
