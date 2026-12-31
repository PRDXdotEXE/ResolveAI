export const CONVERSATION_QUERY = 'conversation';

export function readConversationParam(
  search: string | URLSearchParams | null | undefined,
): string | null {
  if (!search) {
    return null;
  }
  const params =
    typeof search === 'string'
      ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search)
      : search;
  const value = params.get(CONVERSATION_QUERY)?.trim();
  return value ? value : null;
}

export function withConversationParam(
  pathname: string,
  conversationId: string | null,
  currentSearch = '',
): string {
  const params = new URLSearchParams(
    currentSearch.startsWith('?') ? currentSearch.slice(1) : currentSearch,
  );
  if (conversationId) {
    params.set(CONVERSATION_QUERY, conversationId);
  } else {
    params.delete(CONVERSATION_QUERY);
  }
  const query = params.toString();
  return query ? `${pathname}?${query}` : pathname;
}

export function demoSwitchHref(
  role: 'CUSTOMER' | 'AGENT',
  conversationId: string | null,
): string {
  const pathname = role === 'CUSTOMER' ? '/chat' : '/inbox';
  return withConversationParam(pathname, conversationId);
}
