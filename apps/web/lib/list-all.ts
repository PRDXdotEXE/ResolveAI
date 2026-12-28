import type { Conversation, ConversationStatus } from '@resolveai/shared';
import { api } from './api';

const MAX_PAGES = 20;

export async function listAllConversations(
  token: string,
  status?: ConversationStatus,
): Promise<{ conversations: Conversation[]; complete: boolean }> {
  const conversations: Conversation[] = [];
  let cursor: string | undefined;

  for (let pageIndex = 0; pageIndex < MAX_PAGES; pageIndex += 1) {
    const page = await api.conversations.list(token, {
      cursor,
      limit: 100,
      status,
    });
    conversations.push(...page.conversations);
    if (!page.nextCursor) {
      return { conversations, complete: true };
    }
    cursor = page.nextCursor;
  }

  return { conversations, complete: false };
}
