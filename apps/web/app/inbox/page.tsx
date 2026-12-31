'use client';

import { ChevronLeft, Filter, PanelRight, Search } from 'lucide-react';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type {
  AiDraft,
  Conversation,
  DraftCitation,
  Message,
  RejectReasonPreset,
} from '@resolveai/shared';
import { AIDraftCard } from '@/components/AIDraftCard';
import { AuthPanel } from '@/components/AuthPanel';
import { useAuth } from '@/components/AuthProvider';
import { Avatar } from '@/components/Avatar';
import { Composer } from '@/components/Composer';
import { ConnectionPill } from '@/components/ConnectionPill';
import { DocumentPreview } from '@/components/DocumentPreview';
import { IntelligencePanel } from '@/components/IntelligencePanel';
import { MessageThread } from '@/components/MessageThread';
import { ConversationStatusBadge } from '@/components/StatusBadge';
import { useResolveSocket } from '@/hooks/useResolveSocket';
import { api } from '@/lib/api';
import {
  readConversationParam,
  withConversationParam,
} from '@/lib/conversation-route';
import { listAllConversations } from '@/lib/list-all';
import { stripCitationIds } from '@/lib/citation-text';
import { socketUserFacingError, userFacingError } from '@/lib/errors';
import { formatRelativeTime, previewText } from '@/lib/format';
import {
  matchesConversationQuery,
  matchesInboxQueue,
  matchesStatusFilter,
  parseInboxQueue,
  type InboxStatusFilter,
} from '@/lib/inbox-filters';
import {
  joinConversation,
  leaveConversation,
  markConversationRead,
  recoverMissedMessages,
  sendConversationMessage,
  startTyping,
  stopTyping,
} from '@/lib/socket';
import {
  applyDraftStale,
  applyIncomingMessage,
  applyReadReceipt,
  createOptimisticMessage,
  createRequestGate,
  AI_DRAFT_UNAVAILABLE_MESSAGE,
  inboxDraftArea,
  inboxDraftView,
  isAgentRole,
  isAiDraftFailure,
  type DraftGenerationState,
  lastPersistedMessageId,
  latestDraft,
  latestMessage,
  replaceOptimisticMessage,
  unreadCount,
  upsertConversation,
  upsertDraft,
  type InboxFilter,
} from '@/lib/thread-state';

const filters: Array<{ id: InboxFilter; label: string }> = [
  { id: 'ALL', label: 'All' },
  { id: 'OPEN', label: 'Open' },
  { id: 'RESOLVED', label: 'Resolved' },
];

export default function InboxPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-0 flex-1 place-items-center text-sm text-[var(--text-secondary)]">
          Loading inbox…
        </main>
      }
    >
      <InboxKeyed />
    </Suspense>
  );
}

function InboxKeyed() {
  const queue = parseInboxQueue(useSearchParams().get('queue'));
  return <AgentInboxPage key={queue} />;
}

function AgentInboxPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const queue = parseInboxQueue(searchParams.get('queue'));
  const requestedConversationId = readConversationParam(searchParams);
  const { user, token, loading, loginDemo, switchingDemo } = useAuth();
  const { socket, connection, retry: retrySocket } = useResolveSocket(token);
  const [filter, setFilter] = useState<InboxFilter>(queue === 'inbox' ? 'OPEN' : 'ALL');
  const [query, setQuery] = useState('');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(
    requestedConversationId,
  );
  const [messages, setMessages] = useState<Message[]>([]);
  const [drafts, setDrafts] = useState<AiDraft[]>([]);
  const [previews, setPreviews] = useState<
    Record<string, { latest: Message | null; unread: number }>
  >({});
  const [composer, setComposer] = useState('');
  const [typingName, setTypingName] = useState<string | null>(null);
  const [pane, setPane] = useState<'list' | 'thread'>('list');
  const [intelOpen, setIntelOpen] = useState(false);
  const [citation, setCitation] = useState<DraftCitation | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [generation, setGeneration] = useState<DraftGenerationState>({
    status: 'idle',
  });
  const [acting, setActing] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const messagesRef = useRef(messages);
  const threadGate = useRef(createRequestGate());
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const selected = useMemo(
    () => conversations.find((item) => item.id === selectedId) ?? null,
    [conversations, selectedId],
  );
  const currentDraft = latestDraft(drafts);
  const draftArea = inboxDraftArea({
    messages,
    drafts,
    customerId: selected?.customerId,
  });
  const draftView = inboxDraftView({ area: draftArea, generation });
  const generating = draftView.status === 'generating';
  const visibleConversations = useMemo(() => {
    if (!user) {
      return conversations;
    }
    return conversations.filter(
      (conversation) =>
        matchesInboxQueue(conversation, queue, user.id) &&
        matchesStatusFilter(conversation, filter) &&
        matchesConversationQuery(
          conversation,
          previews[conversation.id]?.latest?.body,
          query,
        ),
    );
  }, [conversations, filter, previews, query, queue, user]);

  const loadPreviews = useCallback(
    async (items: Conversation[]) => {
      if (!token || !user) {
        return;
      }
      const entries = await Promise.all(
        items.map(async (conversation) => {
          try {
            const detail = await api.conversations.getAllMessages(
              token,
              conversation.id,
            );
            return [
              conversation.id,
              {
                latest: latestMessage(detail.messages),
                unread: unreadCount(detail.messages, user.id),
              },
            ] as const;
          } catch {
            return null;
          }
        }),
      );
      setPreviews((current) => {
        const next = { ...current };
        for (const entry of entries) {
          if (entry) {
            next[entry[0]] = entry[1];
          }
        }
        return next;
      });
    },
    [token, user],
  );

  const loadConversations = useCallback(
    async (_cursor?: string, nextFilter: InboxStatusFilter = filter) => {
      if (!token || !user) {
        return;
      }
      await Promise.resolve();
      setLoadingList(true);
      setListError(null);
      try {
        const page = await listAllConversations(token);
        setConversations(page.conversations);
        setSelectedId((current) => {
          if (
            requestedConversationId &&
            page.conversations.some(
              (conversation) => conversation.id === requestedConversationId,
            )
          ) {
            return requestedConversationId;
          }
          if (current) {
            return current;
          }
          const first = page.conversations.find(
            (conversation) =>
              matchesInboxQueue(conversation, queue, user.id) &&
              matchesStatusFilter(conversation, nextFilter),
          );
          return first?.id ?? null;
        });
        void loadPreviews(page.conversations);
      } catch (caught) {
        setListError(userFacingError(caught));
      } finally {
        setLoadingList(false);
      }
    },
    [filter, loadPreviews, queue, requestedConversationId, token, user],
  );

  const loadThread = useCallback(
    async (conversationId: string) => {
      if (!token || !user) {
        return;
      }
      const requestId = threadGate.current.next();
      await Promise.resolve();
      setMessages([]);
      setDrafts([]);
      setLoadingThread(true);
      setThreadError(null);
      setDraftError(null);
      setGeneration({ status: 'idle' });
      setEditingDraftId(null);
      setComposer('');
      try {
        const [detail, draftPage] = await Promise.all([
          api.conversations.getAllMessages(token, conversationId),
          api.drafts.list(token, conversationId),
        ]);
        if (!threadGate.current.isCurrent(requestId)) {
          return;
        }
        setMessages(detail.messages);
        setDrafts(draftPage.drafts);
        setConversations((current) => upsertConversation(current, detail.conversation));
        setPreviews((current) => ({
          ...current,
          [conversationId]: {
            latest: latestMessage(detail.messages),
            unread: unreadCount(detail.messages, user.id),
          },
        }));
      } catch (caught) {
        if (threadGate.current.isCurrent(requestId)) {
          setThreadError(userFacingError(caught));
        }
      } finally {
        if (threadGate.current.isCurrent(requestId)) {
          setLoadingThread(false);
        }
      }
    },
    [token, user],
  );

  useEffect(() => {
    if (!(token && isAgentRole(user?.role))) {
      return;
    }
    queueMicrotask(() => {
      void loadConversations();
    });
  }, [loadConversations, token, user?.role]);

  useEffect(() => {
    const next = withConversationParam(
      pathname,
      selectedId,
      searchParams.toString(),
    );
    const current = `${pathname}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    if (next !== current) {
      router.replace(next, { scroll: false });
    }
  }, [pathname, router, searchParams, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      return;
    }
    queueMicrotask(() => {
      void loadThread(selectedId);
    });
  }, [loadThread, selectedId]);

  useEffect(() => {
    if (!socket || !token || !user || !isAgentRole(user.role)) {
      return;
    }

    const onQueueMessage = ({ message }: { message: Message }) => {
      setPreviews((current) => ({
        ...current,
        [message.conversationId]: {
          latest: message,
          unread:
            message.conversationId === selectedId
              ? 0
              : (current[message.conversationId]?.unread ?? 0) + 1,
        },
      }));
      void loadConversations();
    };
    const onDraftReady = ({ draft }: { draft: AiDraft }) => {
      if (draft.conversationId === selectedId) {
        setDrafts((current) => upsertDraft(current, draft));
      }
    };
    const onDraftStale = (event: {
      conversationId: string;
      draftIds: string[];
      drafts: AiDraft[];
    }) => {
      if (event.conversationId === selectedId) {
        setDrafts((current) => applyDraftStale(current, event));
        setEditingDraftId(null);
      }
    };
    const onConversationUpdated = ({
      conversation,
    }: {
      conversation: Conversation;
    }) => {
      setConversations((current) => upsertConversation(current, conversation));
    };

    socket.on('message:new', onQueueMessage);
    socket.on('draft:ready', onDraftReady);
    socket.on('draft:stale', onDraftStale);
    socket.on('conversation:updated', onConversationUpdated);
    return () => {
      socket.off('message:new', onQueueMessage);
      socket.off('draft:ready', onDraftReady);
      socket.off('draft:stale', onDraftStale);
      socket.off('conversation:updated', onConversationUpdated);
    };
  }, [loadConversations, selectedId, socket, token, user]);

  useEffect(() => {
    if (!socket || !selectedId || !user) {
      return;
    }

    let cancelled = false;
    const conversationId = selectedId;

    async function attach() {
      try {
        const scoped = messagesRef.current.filter(
          (message) => message.conversationId === conversationId,
        );
        const lastSeen = lastPersistedMessageId(scoped, conversationId);
        if (lastSeen) {
          const recovered = await recoverMissedMessages(
            socket!,
            conversationId,
            lastSeen,
            scoped,
          );
          if (!cancelled) {
            setMessages(recovered);
          }
        } else {
          const joined = await joinConversation(socket!, conversationId);
          if (!joined.ok) {
            throw new Error(joined.error.message);
          }
        }
      } catch (caught) {
        if (!cancelled) {
          setThreadError(userFacingError(caught));
        }
      }
    }

    void attach();

    const onNew = ({ message }: { message: Message }) => {
      if (message.conversationId === conversationId) {
        setMessages((current) => applyIncomingMessage(current, message));
      }
    };
    const onTypingStart = (event: {
      conversationId: string;
      userId: string;
      name: string;
    }) => {
      if (event.conversationId === conversationId && event.userId !== user.id) {
        setTypingName(event.name);
      }
    };
    const onTypingStop = (event: { conversationId: string; userId: string }) => {
      if (event.conversationId === conversationId && event.userId !== user.id) {
        setTypingName(null);
      }
    };
    const onRead = (receipt: {
      conversationId: string;
      readerId: string;
      upToMessageId: string;
      readAt: string;
      messageIds: string[];
    }) => {
      if (receipt.conversationId === conversationId) {
        setMessages((current) => applyReadReceipt(current, receipt));
      }
    };

    socket.on('message:new', onNew);
    socket.on('typing:start', onTypingStart);
    socket.on('typing:stop', onTypingStop);
    socket.on('messages:read_receipt', onRead);
    socket.on('connect', attach);

    return () => {
      cancelled = true;
      socket.off('message:new', onNew);
      socket.off('typing:start', onTypingStart);
      socket.off('typing:stop', onTypingStop);
      socket.off('messages:read_receipt', onRead);
      socket.off('connect', attach);
      void leaveConversation(socket, conversationId).catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, selectedId, user?.id]);

  useEffect(() => {
    if (!socket || !selectedId || !user || messages.length === 0) {
      return;
    }
    const last = latestMessage(
      messages.filter((message) => message.conversationId === selectedId),
    );
    if (
      !last ||
      last.conversationId !== selectedId ||
      last.senderId === user.id ||
      last.id.startsWith('pending:')
    ) {
      return;
    }
    void markConversationRead(socket, {
      conversationId: selectedId,
      upToMessageId: last.id,
    }).catch(() => undefined);
  }, [messages, selectedId, socket, user]);

  async function handleSend() {
    if (!token || !user || !selectedId || !composer.trim()) {
      return;
    }
    const body = composer.trim();
    const clientMessageId = crypto.randomUUID();
    const optimistic = createOptimisticMessage({
      conversationId: selectedId,
      senderId: user.id,
      body,
      clientMessageId,
    });
    setComposer('');
    setSending(true);
    setThreadError(null);
    setDraftError(null);
    if (editingDraftId) {
      try {
        const result = await api.drafts.editAndSend(token, editingDraftId, {
          editedBody: body,
        });
        setDrafts((current) => upsertDraft(current, result.draft));
        setMessages((current) => applyIncomingMessage(current, result.message));
        setEditingDraftId(null);
      } catch (caught) {
        setDraftError(userFacingError(caught));
        setComposer(body);
      } finally {
        setSending(false);
      }
      return;
    }
    setMessages((current) => applyIncomingMessage(current, optimistic));
    try {
      if (socket?.connected) {
        const ack = await sendConversationMessage(socket, {
          conversationId: selectedId,
          body,
          clientMessageId,
        });
        if (!ack.ok) {
          throw new Error(socketUserFacingError(ack.error));
        }
        setMessages((current) =>
          replaceOptimisticMessage(current, clientMessageId, ack.message),
        );
      } else {
        const result = await api.conversations.sendMessage(token, selectedId, {
          body,
          clientMessageId,
        });
        setMessages((current) =>
          replaceOptimisticMessage(current, clientMessageId, result.message),
        );
      }
    } catch (caught) {
      setThreadError(userFacingError(caught));
      setMessages((current) =>
        current.filter((message) => message.id !== optimistic.id),
      );
      setComposer(body);
    } finally {
      setSending(false);
    }
  }

  async function handleStatusToggle() {
    if (!token || !selected) {
      return;
    }
    const nextStatus = selected.status === 'OPEN' ? 'RESOLVED' : 'OPEN';
    try {
      const result = await api.conversations.updateStatus(
        token,
        selected.id,
        nextStatus,
      );
      setConversations((current) => upsertConversation(current, result.conversation));
      if (filter !== 'ALL' && result.conversation.status !== filter) {
        setMessages([]);
        setDrafts([]);
        setSelectedId(null);
        void loadConversations();
      }
    } catch (caught) {
      setThreadError(userFacingError(caught));
    }
  }

  async function handleGenerate() {
    if (!token || !selectedId) {
      return;
    }
    setGeneration({ status: 'generating' });
    setDraftError(null);
    try {
      const result = await api.drafts.generate(token, selectedId);
      setDrafts((current) => upsertDraft(current, result.draft));
      setEditingDraftId(null);
      setGeneration({ status: 'idle' });
    } catch (caught) {
      if (isAiDraftFailure(caught)) {
        setGeneration({
          status: 'unavailable',
          message: AI_DRAFT_UNAVAILABLE_MESSAGE,
        });
        setDraftError(AI_DRAFT_UNAVAILABLE_MESSAGE);
        return;
      }
      setGeneration({ status: 'idle' });
      setDraftError(userFacingError(caught));
    }
  }

  async function handleApprove() {
    if (!token || !draftArea.draft || acting) {
      return;
    }
    setActing(true);
    setDraftError(null);
    try {
      const result = await api.drafts.approve(token, draftArea.draft.id);
      setDrafts((current) => upsertDraft(current, result.draft));
      setMessages((current) => applyIncomingMessage(current, result.message));
      setEditingDraftId(null);
      setComposer('');
    } catch (caught) {
      setDraftError(userFacingError(caught));
    } finally {
      setActing(false);
    }
  }

  function handleEdit() {
    if (!draftArea.draft) {
      return;
    }
    setComposer(stripCitationIds(draftArea.draft.draftText, draftArea.draft.citations));
    setEditingDraftId(draftArea.draft.id);
  }

  async function handleReject(reason: RejectReasonPreset) {
    if (!token || !draftArea.draft || acting) {
      return;
    }
    setActing(true);
    setDraftError(null);
    try {
      const result = await api.drafts.reject(token, draftArea.draft.id, { reason });
      setDrafts((current) => upsertDraft(current, result.draft));
      setEditingDraftId(null);
      setComposer('');
    } catch (caught) {
      setDraftError(userFacingError(caught));
    } finally {
      setActing(false);
    }
  }

  async function switchToDemoAgent() {
    setSwitching(true);
    try {
      await loginDemo({ role: 'AGENT' });
    } catch (caught) {
      setListError(userFacingError(caught));
    } finally {
      setSwitching(false);
    }
  }

  if (loading) {
    return (
      <main className="grid min-h-0 flex-1 place-items-center text-sm text-[var(--text-secondary)]">
        Checking your session…
      </main>
    );
  }

  if (switchingDemo) {
    return (
      <main className="grid min-h-0 flex-1 place-items-center text-sm text-[var(--text-secondary)]">
        Switching…
      </main>
    );
  }

  if (!user || !token) {
    return (
      <main className="px-4 py-10">
        <AuthPanel
          title="Agent Inbox"
          subtitle="Sign in as the demo agent to review live conversations, AI drafts, and the knowledge base."
        />
      </main>
    );
  }

  if (!isAgentRole(user.role)) {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <section className="rounded-2xl border border-[var(--border)] bg-white p-6 shadow-[var(--shadow-sm)]">
          <h1 className="text-2xl font-semibold">Agent Inbox</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
            The inbox is limited to agents and admins. You are signed in as a customer.
            Switch to the demo agent to review drafts and reply.
          </p>
          {listError ? (
            <p className="mt-3 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
              {listError}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void switchToDemoAgent()}
            disabled={switching}
            className="mt-4 h-10 rounded-md bg-[var(--primary-fill)] px-4 text-sm font-semibold text-white disabled:opacity-60"
          >
            {switching ? 'Switching…' : 'Sign in as Demo Agent'}
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="flex min-h-0 flex-1 bg-[var(--app-bg)]">
      <aside
        className={`min-h-0 w-full flex-col border-r border-[var(--border)] bg-white lg:w-[290px] lg:shrink-0 ${
          pane === 'thread' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <div className="border-b border-[var(--border)] px-4 py-3">
          <h1 className="text-lg font-semibold">Inbox</h1>
          <p className="text-xs text-[var(--text-secondary)]">
            Manage customer conversations
          </p>
          <div className="mt-3 flex items-center gap-2">
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Search conversations</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                strokeWidth={2}
                aria-hidden
              />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search conversations"
                className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-tertiary)] pr-3 pl-9 text-sm outline-none focus:border-[var(--primary)] focus:bg-white"
              />
            </label>
            <button
              type="button"
              className="grid h-10 w-10 place-items-center rounded-lg border border-[var(--border)] text-[var(--text-secondary)]"
              aria-label="Filter conversations"
              onClick={() => {
                const next =
                  filter === 'OPEN'
                    ? 'RESOLVED'
                    : filter === 'RESOLVED'
                      ? 'ALL'
                      : 'OPEN';
                setFilter(next);
                setSelectedId(null);
                void loadConversations(undefined, next);
              }}
            >
              <Filter className="h-4 w-4" strokeWidth={2} />
            </button>
          </div>
          <div className="mt-2 flex gap-1" aria-label="Conversation status">
            {filters.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={filter === item.id}
                onClick={() => {
                  setFilter(item.id);
                  setSelectedId(null);
                  void loadConversations(undefined, item.id);
                }}
                className={`h-8 rounded-md px-2.5 text-xs font-semibold ${
                  filter === item.id
                    ? 'bg-[var(--primary-fill)] text-white'
                    : 'bg-white text-[var(--text-secondary)] ring-1 ring-[var(--border)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {loadingList && conversations.length === 0 ? (
            <p className="px-4 py-6 text-sm text-[var(--text-secondary)]">
              Loading queue…
            </p>
          ) : listError ? (
            <p className="m-3 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
              {listError}
            </p>
          ) : visibleConversations.length === 0 ? (
            <p className="px-4 py-6 text-sm text-[var(--text-secondary)]">
              No conversations in this filter.
            </p>
          ) : (
            visibleConversations.map((conversation) => {
              const preview = previews[conversation.id];
              const active = selectedId === conversation.id;
              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(conversation.id);
                    setPane('thread');
                  }}
                  className={`flex w-full gap-3 border-b border-[var(--border)] px-3 py-3 text-left ${
                    active
                      ? 'bg-[var(--primary-light)] shadow-[inset_0_0_0_1px_var(--ai-border)]'
                      : 'hover:bg-[var(--surface-tertiary)]'
                  }`}
                >
                  <Avatar label={conversation.subject} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-semibold">
                        {conversation.subject}
                      </span>
                      <span className="shrink-0 text-[11px] text-[var(--text-secondary)]">
                        {formatRelativeTime(conversation.updatedAt)}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-[var(--text-secondary)]">
                      {preview?.latest
                        ? previewText(preview.latest.body)
                        : 'Open to load the latest message'}
                    </span>
                    <span className="mt-1.5 flex items-center justify-between gap-2">
                      <ConversationStatusBadge status={conversation.status} />
                      {preview && preview.unread > 0 ? (
                        <span className="rounded-full bg-[var(--primary-fill)] px-1.5 py-0.5 text-[11px] font-semibold text-white">
                          {preview.unread} unread
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
              );
            })
          )}
        </div>
      </aside>

      <section
        className={`min-h-0 min-w-0 flex-1 flex-col bg-white ${
          pane === 'list' ? 'hidden lg:flex' : 'flex'
        }`}
      >
        {selected ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setPane('list')}
                  className="grid h-9 w-9 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] lg:hidden"
                  aria-label="Back to conversations"
                >
                  <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                </button>
                <Avatar label={selected.subject} size={36} />
                <div className="min-w-0">
                  <h2 className="line-clamp-2 font-semibold break-words">{selected.subject}</h2>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <ConversationStatusBadge status={selected.status} />
                    <ConnectionPill state={connection} />
                    {connection === 'timed_out' ? (
                      <button
                        type="button"
                        onClick={retrySocket}
                        className="h-8 rounded-md border border-[var(--border)] bg-white px-2 text-xs font-semibold"
                      >
                        Retry
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIntelOpen(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border)] bg-white px-2.5 text-xs font-semibold xl:hidden"
                >
                  <PanelRight className="h-4 w-4" strokeWidth={2} aria-hidden />
                  Sources
                </button>
                <button
                  type="button"
                  onClick={() => void handleStatusToggle()}
                  className="h-9 rounded-md border border-[var(--border)] bg-white px-3 text-xs font-semibold"
                >
                  {selected.status === 'OPEN' ? 'Resolve' : 'Reopen'}
                </button>
              </div>
            </div>
            {threadError ? (
              <p className="mx-4 mt-3 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
                {threadError}
              </p>
            ) : null}
            {loadingThread ? (
              <div className="flex flex-1 items-center justify-center text-sm text-[var(--text-secondary)]">
                Loading thread…
              </div>
            ) : (
              <MessageThread
                messages={selectedId ? messages : []}
                currentUser={user}
                typingName={typingName}
                emptyLabel="No messages in this conversation yet."
                peerLabel={selected.subject}
              />
            )}
            {draftView.status !== 'hidden' ? (
              <AIDraftCard
                key={draftArea.draft?.id ?? 'generate'}
                draft={draftArea.draft}
                generating={generating}
                acting={acting}
                error={draftError}
                unavailable={draftView.status === 'unavailable'}
                onGenerate={() => void handleGenerate()}
                onApprove={() => void handleApprove()}
                onEdit={handleEdit}
                onReject={(reason) => void handleReject(reason)}
                onOpenCitation={setCitation}
              />
            ) : draftError ? (
              <p
                role="alert"
                className="mx-4 mt-3 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]"
              >
                {draftError}
              </p>
            ) : null}
            <Composer
              value={composer}
              onChange={setComposer}
              onSend={() => void handleSend()}
              onTyping={(typing) => {
                if (!socket || !selectedId) {
                  return;
                }
                if (typing) {
                  startTyping(socket, selectedId);
                } else {
                  stopTyping(socket, selectedId);
                }
              }}
              disabled={sending || acting}
              placeholder="Write a manual reply…"
              sendLabel="Reply"
            />
          </>
        ) : (
          <div className="flex flex-1 items-center justify-center px-6 text-sm text-[var(--text-secondary)]">
            Select a conversation from the queue.
          </div>
        )}
      </section>

      <aside className="hidden min-h-0 w-[300px] shrink-0 flex-col border-l border-[var(--border)] xl:flex">
        <IntelligencePanel
          token={token}
          draft={currentDraft}
          conversation={selected}
          messages={messages}
          conversations={conversations}
        />
      </aside>

      {intelOpen ? (
        <div className="fixed inset-0 z-30 xl:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-slate-900/40"
            aria-label="Close sources"
            onClick={() => setIntelOpen(false)}
          />
          <div className="absolute inset-y-0 right-0 flex w-[min(100%,320px)] flex-col border-l border-[var(--border)] bg-white shadow-[var(--shadow-card)]">
            <IntelligencePanel
              token={token}
              draft={currentDraft}
              conversation={selected}
              messages={messages}
              conversations={conversations}
              onClose={() => setIntelOpen(false)}
            />
          </div>
        </div>
      ) : null}

      <DocumentPreview
        open={citation !== null}
        title={citation?.documentTitle ?? ''}
        body={citation?.excerpt ?? ''}
        meta={citation ? `Chunk ${citation.chunkId}` : null}
        onClose={() => setCitation(null)}
      />
    </main>
  );
}
