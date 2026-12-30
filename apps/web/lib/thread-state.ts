import type {
  AiDraft,
  Conversation,
  ConversationStatus,
  DraftStaleEvent,
  Message,
  MessagesReadReceipt,
} from '@resolveai/shared';
import { mergeMessagesById } from './socket';

export type InboxFilter = ConversationStatus | 'ALL';

export type ConversationPreview = {
  conversation: Conversation;
  latestMessage: Message | null;
  unreadCount: number;
};

export function applyIncomingMessage(
  messages: Message[],
  incoming: Message,
): Message[] {
  const withoutMatchingPending =
    incoming.clientMessageId && !incoming.id.startsWith('pending:')
      ? messages.filter(
          (message) =>
            !(
              message.id.startsWith('pending:') &&
              message.clientMessageId === incoming.clientMessageId
            ),
        )
      : messages;
  return mergeMessagesById(withoutMatchingPending, [incoming]);
}

export function createRequestGate() {
  let current = 0;
  return {
    next(): number {
      current += 1;
      return current;
    },
    isCurrent(id: number): boolean {
      return id === current;
    },
  };
}

export function applyReadReceipt(
  messages: Message[],
  receipt: MessagesReadReceipt,
): Message[] {
  const ids = new Set(receipt.messageIds);
  return messages.map((message) =>
    ids.has(message.id) ? { ...message, readAt: receipt.readAt } : message,
  );
}

export function unreadCount(messages: Message[], currentUserId: string): number {
  return messages.filter(
    (message) => message.senderId !== currentUserId && message.readAt === null,
  ).length;
}

export function latestMessage(messages: Message[]): Message | null {
  return messages.length > 0 ? (messages[messages.length - 1] ?? null) : null;
}

export function messagesForConversation(
  messages: Message[],
  conversationId: string,
): Message[] {
  return messages.filter((message) => message.conversationId === conversationId);
}

export function lastPersistedMessageId(
  messages: Message[],
  conversationId?: string,
): string | null {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (
      message &&
      !message.id.startsWith('pending:') &&
      (!conversationId || message.conversationId === conversationId)
    ) {
      return message.id;
    }
  }
  return null;
}

export function canReviewDraft(draft: AiDraft | null | undefined): boolean {
  return draft?.status === 'PENDING';
}

export function latestDraft(drafts: AiDraft[]): AiDraft | null {
  return drafts[0] ?? null;
}

export type InboxDraftArea = {
  visible: boolean;
  draft: AiDraft | null;
};

export type DraftGenerationState =
  | { status: 'idle' }
  | { status: 'generating' }
  | { status: 'unavailable'; message: string };

export type InboxDraftView =
  | { status: 'hidden' }
  | { status: 'idle'; draft: AiDraft | null }
  | { status: 'generating'; draft: AiDraft | null }
  | { status: 'ready'; draft: AiDraft }
  | { status: 'unavailable'; draft: AiDraft | null; message: string };

export const AI_DRAFT_UNAVAILABLE_MESSAGE =
  'AI draft unavailable. Reply manually or retry.';

export function inboxDraftView(input: {
  area: InboxDraftArea;
  generation: DraftGenerationState;
}): InboxDraftView {
  if (!input.area.visible) {
    return { status: 'hidden' };
  }
  if (input.generation.status === 'generating') {
    return { status: 'generating', draft: input.area.draft };
  }
  if (input.generation.status === 'unavailable') {
    return {
      status: 'unavailable',
      draft: input.area.draft,
      message: input.generation.message,
    };
  }
  if (input.area.draft) {
    return { status: 'ready', draft: input.area.draft };
  }
  return { status: 'idle', draft: null };
}

export function isAiDraftFailure(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const candidate = error as { status?: unknown; code?: unknown };
  return (
    candidate.code === 'AI_TIMEOUT' ||
    candidate.code === 'AI_PROVIDER_ERROR' ||
    candidate.code === 'AI_UNAVAILABLE' ||
    candidate.code === 'AI_INVALID_RESPONSE' ||
    candidate.status === 502 ||
    candidate.status === 503 ||
    candidate.status === 504
  );
}

export function inboxDraftArea(input: {
  messages: Message[];
  drafts: AiDraft[];
  customerId: string | null | undefined;
}): InboxDraftArea {
  const last = latestMessage(input.messages);
  if (!last || !input.customerId || last.senderId !== input.customerId) {
    return { visible: false, draft: null };
  }

  const pending =
    input.drafts.find(
      (draft) =>
        draft.triggerMessageId === last.id && draft.status === 'PENDING',
    ) ?? null;

  return { visible: true, draft: pending };
}

export function upsertDraft(drafts: AiDraft[], draft: AiDraft): AiDraft[] {
  const rest = drafts.filter((item) => item.id !== draft.id);
  return [draft, ...rest].sort((left, right) => {
    const created = right.createdAt.localeCompare(left.createdAt);
    return created !== 0 ? created : right.id.localeCompare(left.id);
  });
}

export function applyDraftStale(
  drafts: AiDraft[],
  event: DraftStaleEvent,
): AiDraft[] {
  const byId = new Map(event.drafts.map((draft) => [draft.id, draft]));
  const staleIds = new Set(event.draftIds);
  return drafts.map((draft) => {
    const updated = byId.get(draft.id);
    if (updated) {
      return updated;
    }
    if (staleIds.has(draft.id) && draft.status === 'PENDING') {
      return { ...draft, status: 'STALE' };
    }
    return draft;
  });
}

export function filterConversations(
  conversations: Conversation[],
  filter: InboxFilter,
): Conversation[] {
  if (filter === 'ALL') {
    return conversations;
  }
  return conversations.filter((conversation) => conversation.status === filter);
}

export function upsertConversation(
  conversations: Conversation[],
  conversation: Conversation,
): Conversation[] {
  const rest = conversations.filter((item) => item.id !== conversation.id);
  return [conversation, ...rest].sort((left, right) => {
    const created = right.createdAt.localeCompare(left.createdAt);
    return created !== 0 ? created : right.id.localeCompare(left.id);
  });
}

export function isAgentRole(role: string | undefined): boolean {
  return role === 'AGENT' || role === 'ADMIN';
}

export function createOptimisticMessage(input: {
  conversationId: string;
  senderId: string;
  body: string;
  clientMessageId: string;
}): Message {
  return {
    id: `pending:${input.clientMessageId}`,
    conversationId: input.conversationId,
    senderId: input.senderId,
    body: input.body,
    clientMessageId: input.clientMessageId,
    readAt: null,
    createdAt: new Date().toISOString(),
  };
}

export function replaceOptimisticMessage(
  messages: Message[],
  clientMessageId: string,
  persisted: Message,
): Message[] {
  const withoutPending = messages.filter(
    (message) =>
      !(
        message.clientMessageId === clientMessageId &&
        message.id.startsWith('pending:')
      ),
  );
  return mergeMessagesById(withoutPending, [persisted]);
}

export function markOptimisticFailed(
  messages: Message[],
  clientMessageId: string,
): Message[] {
  return messages.map((message) =>
    message.clientMessageId === clientMessageId && message.id.startsWith('pending:')
      ? { ...message, body: message.body }
      : message,
  );
}
