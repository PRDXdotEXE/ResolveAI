'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AiDraft, Conversation, Message } from '@resolveai/shared';
import { AuthPanel } from '@/components/AuthPanel';
import { useAuth } from '@/components/AuthProvider';
import { Composer } from '@/components/Composer';
import { ConnectionPill } from '@/components/ConnectionPill';
import { DraftInspector } from '@/components/DraftInspector';
import { KnowledgeBasePanel } from '@/components/KnowledgeBasePanel';
import { MessageThread } from '@/components/MessageThread';
import { ConversationStatusBadge } from '@/components/StatusBadge';
import { useResolveSocket } from '@/hooks/useResolveSocket';
import { api } from '@/lib/api';
import { userFacingError } from '@/lib/errors';
import { formatRelativeTime, previewText } from '@/lib/format';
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
  isAgentRole,
  lastPersistedMessageId,
  latestDraft,
  latestMessage,
  replaceOptimisticMessage,
  unreadCount,
  upsertConversation,
  upsertDraft,
  type InboxFilter,
} from '@/lib/thread-state';

const filters: InboxFilter[] = ['OPEN', 'RESOLVED', 'ALL'];

export default function AgentInboxPage() {
  const { user, token, loading, loginDemo } = useAuth();
  const { socket, connection } = useResolveSocket(token);
  const [filter, setFilter] = useState<InboxFilter>('OPEN');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [drafts, setDrafts] = useState<AiDraft[]>([]);
  const [previews, setPreviews] = useState<
    Record<string, { latest: Message | null; unread: number }>
  >({});
  const [composer, setComposer] = useState('');
  const [typingName, setTypingName] = useState<string | null>(null);
  const [tab, setTab] = useState<'draft' | 'kb'>('draft');
  const [listError, setListError] = useState<string | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [draftError, setDraftError] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [acting, setActing] = useState(false);
  const [staleWarning, setStaleWarning] = useState(false);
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
    async (cursor?: string, nextFilter: InboxFilter = filter) => {
      if (!token) {
        return;
      }
      await Promise.resolve();
      setLoadingList(true);
      setListError(null);
      try {
        const page = await api.conversations.list(token, {
          cursor,
          limit: 20,
          status: nextFilter === 'ALL' ? undefined : nextFilter,
        });
        setConversations((current) =>
          cursor ? [...current, ...page.conversations] : page.conversations,
        );
        setNextCursor(page.nextCursor);
        if (!cursor) {
          setSelectedId((current) => current ?? page.conversations[0]?.id ?? null);
        }
        void loadPreviews(page.conversations);
      } catch (caught) {
        setListError(userFacingError(caught));
      } finally {
        setLoadingList(false);
      }
    },
    [filter, loadPreviews, token],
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
      setStaleWarning(false);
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
        if (latestDraft(draftPage.drafts)?.status === 'STALE') {
          setStaleWarning(true);
        }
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
        setStaleWarning(false);
      }
    };
    const onDraftStale = (event: {
      conversationId: string;
      draftIds: string[];
      drafts: AiDraft[];
    }) => {
      if (event.conversationId === selectedId) {
        setDrafts((current) => applyDraftStale(current, event));
        setStaleWarning(true);
      }
    };

    socket.on('message:new', onQueueMessage);
    socket.on('draft:ready', onDraftReady);
    socket.on('draft:stale', onDraftStale);
    return () => {
      socket.off('message:new', onQueueMessage);
      socket.off('draft:ready', onDraftReady);
      socket.off('draft:stale', onDraftStale);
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
    setMessages((current) => applyIncomingMessage(current, optimistic));
    try {
      if (socket?.connected) {
        const ack = await sendConversationMessage(socket, {
          conversationId: selectedId,
          body,
          clientMessageId,
        });
        if (!ack.ok) {
          throw new Error(ack.error.message);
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
    setGenerating(true);
    setDraftError(null);
    try {
      const result = await api.drafts.generate(token, selectedId);
      setDrafts((current) => upsertDraft(current, result.draft));
      setStaleWarning(false);
    } catch (caught) {
      setDraftError(userFacingError(caught));
    } finally {
      setGenerating(false);
    }
  }

  async function handleApprove() {
    if (!token || !currentDraft) {
      return;
    }
    setActing(true);
    setDraftError(null);
    try {
      const result = await api.drafts.approve(token, currentDraft.id);
      setDrafts((current) => upsertDraft(current, result.draft));
      setMessages((current) => applyIncomingMessage(current, result.message));
    } catch (caught) {
      setDraftError(userFacingError(caught));
    } finally {
      setActing(false);
    }
  }

  async function handleEditAndSend(editedBody: string) {
    if (!token || !currentDraft) {
      return;
    }
    setActing(true);
    setDraftError(null);
    try {
      const result = await api.drafts.editAndSend(token, currentDraft.id, {
        editedBody,
      });
      setDrafts((current) => upsertDraft(current, result.draft));
      setMessages((current) => applyIncomingMessage(current, result.message));
    } catch (caught) {
      setDraftError(userFacingError(caught));
    } finally {
      setActing(false);
    }
  }

  async function handleReject() {
    if (!token || !currentDraft) {
      return;
    }
    setActing(true);
    setDraftError(null);
    try {
      const result = await api.drafts.reject(token, currentDraft.id);
      setDrafts((current) => upsertDraft(current, result.draft));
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
      <main className="grid min-h-[50vh] place-items-center text-sm text-[var(--muted)]">
        Checking your session…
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
        <section className="rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-6">
          <h1 className="text-2xl font-semibold">Agent Inbox</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            The inbox is limited to agents and admins. You are signed in as a customer.
            Switch to the demo agent to review drafts and reply.
          </p>
          {listError ? (
            <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {listError}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void switchToDemoAgent()}
            disabled={switching}
            className="mt-4 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {switching ? 'Switching…' : 'Sign in as Demo Agent'}
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto flex h-[calc(100vh-4.5rem)] max-w-[1600px] flex-col px-3 py-3 sm:px-4">
      <div className="grid min-h-0 flex-1 overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--panel)] shadow-sm xl:grid-cols-[280px_minmax(0,1fr)_340px]">
        <aside className="flex min-h-0 flex-col border-b border-[var(--line)] xl:border-r xl:border-b-0">
          <div className="border-b border-[var(--line)] px-4 py-3">
            <div className="flex items-center justify-between gap-2">
              <h1 className="font-semibold">Inbox</h1>
              <Link
                href="/evals"
                className="text-xs font-semibold text-[var(--accent-strong)]"
              >
                Evals
              </Link>
            </div>
            <div className="mt-2 flex gap-1">
              {filters.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setFilter(item);
                    setSelectedId(null);
                    void loadConversations(undefined, item);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                    filter === item
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-white text-[var(--muted)] ring-1 ring-[var(--line)]'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {loadingList && conversations.length === 0 ? (
              <p className="px-4 py-6 text-sm text-[var(--muted)]">Loading queue…</p>
            ) : listError ? (
              <p className="m-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {listError}
              </p>
            ) : conversations.length === 0 ? (
              <p className="px-4 py-6 text-sm text-[var(--muted)]">
                No conversations in this filter.
              </p>
            ) : (
              conversations.map((conversation) => {
                const preview = previews[conversation.id];
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => setSelectedId(conversation.id)}
                    className={`flex w-full flex-col gap-1 border-b border-[var(--line)] px-4 py-3 text-left ${
                      selectedId === conversation.id
                        ? 'bg-[var(--accent-soft)]'
                        : 'hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-medium">
                        {conversation.subject}
                      </span>
                      <ConversationStatusBadge status={conversation.status} />
                    </div>
                    <p className="truncate text-xs text-[var(--muted)]">
                      {preview?.latest
                        ? previewText(preview.latest.body)
                        : 'Open to load the latest message'}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                      <span>{formatRelativeTime(conversation.updatedAt)}</span>
                      {preview && preview.unread > 0 ? (
                        <span className="rounded-full bg-[var(--accent)] px-1.5 py-0.5 font-semibold text-white">
                          {preview.unread}
                        </span>
                      ) : null}
                    </div>
                  </button>
                );
              })
            )}
            {nextCursor ? (
              <button
                type="button"
                onClick={() => void loadConversations(nextCursor)}
                className="m-3 w-[calc(100%-1.5rem)] rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm font-medium"
              >
                Load more
              </button>
            ) : null}
          </div>
        </aside>

        <section className="flex min-h-0 flex-col border-b border-[var(--line)] xl:border-r xl:border-b-0">
          {selected ? (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-4 py-3">
                <div>
                  <h2 className="font-semibold">{selected.subject}</h2>
                  <div className="mt-1 flex items-center gap-2">
                    <ConversationStatusBadge status={selected.status} />
                    <ConnectionPill state={connection} />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleStatusToggle()}
                  className="rounded-xl border border-[var(--line)] bg-white px-3 py-1.5 text-xs font-semibold"
                >
                  Mark {selected.status === 'OPEN' ? 'RESOLVED' : 'OPEN'}
                </button>
              </div>
              {threadError ? (
                <p className="mx-4 mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                  {threadError}
                </p>
              ) : null}
              {loadingThread ? (
                <div className="flex flex-1 items-center justify-center text-sm text-[var(--muted)]">
                  Loading thread…
                </div>
              ) : (
                <MessageThread
                  messages={selectedId ? messages : []}
                  currentUser={user}
                  typingName={typingName}
                  emptyLabel="No messages in this conversation yet."
                />
              )}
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
                disabled={sending}
                placeholder="Write a manual reply…"
                sendLabel="Reply"
              />
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-[var(--muted)]">
              Select a conversation from the queue.
            </div>
          )}
        </section>

        <aside className="flex min-h-0 flex-col">
          <div className="flex border-b border-[var(--line)] p-2">
            <button
              type="button"
              onClick={() => setTab('draft')}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${
                tab === 'draft'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)]'
                  : ''
              }`}
            >
              AI Draft
            </button>
            <button
              type="button"
              onClick={() => setTab('kb')}
              className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold ${
                tab === 'kb'
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)]'
                  : ''
              }`}
            >
              Knowledge Base
            </button>
          </div>
          {tab === 'kb' ? (
            <KnowledgeBasePanel token={token} />
          ) : selected ? (
            <DraftInspector
              key={currentDraft?.id ?? 'none'}
              draft={currentDraft}
              generating={generating}
              acting={acting}
              error={draftError}
              staleWarning={staleWarning}
              onGenerate={() => void handleGenerate()}
              onApprove={() => void handleApprove()}
              onEditAndSend={(editedBody) => void handleEditAndSend(editedBody)}
              onReject={() => void handleReject()}
            />
          ) : (
            <p className="p-4 text-sm text-[var(--muted)]">
              Select a conversation to generate and review an AI draft.
            </p>
          )}
        </aside>
      </div>
    </main>
  );
}
