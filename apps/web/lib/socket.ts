import { io, type Socket } from 'socket.io-client';
import type {
  ClientToServerEvents,
  ConversationJoinAck,
  ConversationSyncAck,
  Message,
  MessageSendAck,
  MessageSendPayload,
  MessagesReadAck,
  MessagesReadPayload,
  ServerToClientEvents,
  TypingPayload,
} from '@resolveai/shared';

export type ResolveSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

export type CreateResolveSocketOptions = {
  token: string;
  url?: string;
  autoConnect?: boolean;
};

const DEFAULT_API_URL = 'http://localhost:4000';
const ACK_TIMEOUT_MS = 8_000;

export function createResolveSocket(
  options: CreateResolveSocketOptions,
): ResolveSocket {
  const url = options.url ?? process.env.NEXT_PUBLIC_API_URL ?? DEFAULT_API_URL;

  return io(url, {
    autoConnect: options.autoConnect ?? true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5_000,
    auth: { token: options.token },
    transports: ['websocket', 'polling'],
  });
}

export async function joinConversation(
  socket: ResolveSocket,
  conversationId: string,
): Promise<ConversationJoinAck> {
  return emitWithAck('conversation:join', (ack) => {
    socket.emit('conversation:join', { conversationId }, ack);
  });
}

export async function leaveConversation(
  socket: ResolveSocket,
  conversationId: string,
): Promise<ConversationJoinAck> {
  return emitWithAck('conversation:leave', (ack) => {
    socket.emit('conversation:leave', { conversationId }, ack);
  });
}

export async function sendConversationMessage(
  socket: ResolveSocket,
  payload: MessageSendPayload,
): Promise<MessageSendAck> {
  return emitWithAck('message:send', (ack) => {
    socket.emit('message:send', payload, ack);
  });
}

export function startTyping(socket: ResolveSocket, conversationId: string): void {
  const payload: TypingPayload = { conversationId };
  socket.emit('typing:start', payload);
}

export function stopTyping(socket: ResolveSocket, conversationId: string): void {
  const payload: TypingPayload = { conversationId };
  socket.emit('typing:stop', payload);
}

export async function markConversationRead(
  socket: ResolveSocket,
  payload: MessagesReadPayload,
): Promise<MessagesReadAck> {
  return emitWithAck('messages:read', (ack) => {
    socket.emit('messages:read', payload, ack);
  });
}

export async function syncConversation(
  socket: ResolveSocket,
  conversationId: string,
  lastSeenMessageId: string,
): Promise<ConversationSyncAck> {
  return emitWithAck('conversation:sync', (ack) => {
    socket.emit('conversation:sync', { conversationId, lastSeenMessageId }, ack);
  });
}

export async function recoverMissedMessages(
  socket: ResolveSocket,
  conversationId: string,
  lastSeenMessageId: string,
  existing: Message[] = [],
): Promise<Message[]> {
  const join = await joinConversation(socket, conversationId);
  if (!join.ok) {
    throw new Error(join.error.message);
  }

  const synced = await syncConversation(socket, conversationId, lastSeenMessageId);
  if (!synced.ok) {
    throw new Error(synced.error.message);
  }

  return mergeMessagesById(existing, synced.messages);
}

export function mergeMessagesById(current: Message[], incoming: Message[]): Message[] {
  const byId = new Map<string, Message>();
  for (const message of current) {
    byId.set(message.id, message);
  }
  for (const message of incoming) {
    byId.set(message.id, message);
  }

  return [...byId.values()].sort((left, right) => {
    const created = left.createdAt.localeCompare(right.createdAt);
    return created !== 0 ? created : left.id.localeCompare(right.id);
  });
}

function emitWithAck<T>(
  event: string,
  emit: (ack: (response: T) => void) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Socket acknowledgement timed out for ${event}`));
    }, ACK_TIMEOUT_MS);

    emit((response) => {
      clearTimeout(timer);
      resolve(response);
    });
  });
}
