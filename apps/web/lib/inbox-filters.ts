import type { Conversation, ConversationStatus } from '@resolveai/shared';

export type InboxQueue = 'inbox' | 'assigned' | 'unassigned' | 'all';
export type InboxStatusFilter = ConversationStatus | 'ALL';

export function parseInboxQueue(value: string | null): InboxQueue {
  if (value === 'assigned' || value === 'unassigned' || value === 'all') {
    return value;
  }
  return 'inbox';
}

export function matchesInboxQueue(
  conversation: Conversation,
  queue: InboxQueue,
  userId: string,
): boolean {
  if (queue === 'assigned') {
    return conversation.assignedAgentId === userId;
  }
  if (queue === 'unassigned') {
    return conversation.assignedAgentId === null;
  }
  return true;
}

export function matchesStatusFilter(
  conversation: Conversation,
  status: InboxStatusFilter,
): boolean {
  if (status === 'ALL') {
    return true;
  }
  return conversation.status === status;
}

export function matchesConversationQuery(
  conversation: Conversation,
  preview: string | null | undefined,
  query: string,
): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) {
    return true;
  }
  return (
    conversation.subject.toLowerCase().includes(needle) ||
    (preview ?? '').toLowerCase().includes(needle)
  );
}

export function inboxCounts(conversations: Conversation[], userId: string) {
  return {
    inbox: conversations.filter((item) => item.status === 'OPEN').length,
    assigned: conversations.filter((item) => item.assignedAgentId === userId).length,
    unassigned: conversations.filter((item) => item.assignedAgentId === null).length,
    all: conversations.length,
  };
}
