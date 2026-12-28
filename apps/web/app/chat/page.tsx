'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Conversation, Message } from '@resolveai/shared';
import { AuthPanel } from '@/components/AuthPanel';
import { useAuth } from '@/components/AuthProvider';
import { Composer } from '@/components/Composer';
import { ConnectionPill } from '@/components/ConnectionPill';
import { MessageThread } from '@/components/MessageThread';
import { NewConversationModal } from '@/components/NewConversationModal';
import { ConversationStatusBadge } from '@/components/StatusBadge';
import { useResolveSocket } from '@/hooks/useResolveSocket';
import { api } from '@/lib/api';
import { userFacingError } from '@/lib/errors';
import { formatRelativeTime, previewText } from '@/lib/format';
import {
  joinConversation,
  markConversationRead,
  recoverMissedMessages,
  sendConversationMessage,
  startTyping,
  stopTyping,
} from '@/lib/socket';
import {
  applyIncomingMessage,
  applyReadReceipt,
  createOptimisticMessage,
  createRequestGate,
  lastPersistedMessageId,
  latestMessage,
  replaceOptimisticMessage,
  unreadCount,
  upsertConversation,
} from '@/lib/thread-state';

type PreviewMap = Record<
  string,
  { latest: Message | null; unread: number }
>;

export default function CustomerChatPage() {
  const { user, token, loading } = useAuth();
  const { socket, connection } = useResolveSocket(token);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [previews, setPreviews] = useState<PreviewMap>({});
  const [draft, setDraft] = useState('');
  const [typingName, setTypingName] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState(false);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const messagesRef = useRef(messages);
  const threadGate = useRef(createRequestGate());
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  const selected = useMemo(
    () => conversations.find((item) => item.id === selectedId) ?? null,
    [conversations, selectedId],
  );

  const loadPreviews = useCallback(
    async (items: Conversation[]) => {
      if (!token || !user) {
        return;
      }
      const entries = await Promise.all(
        items.map(async (conversation) => {
          try {
            const detail = await api.conversations.getAllMessages(token, conversation.id);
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
    async (cursor?: string) => {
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
    [loadPreviews, token],
  );

  const loadThread = useCallback(
    async (conversationId: string) => {
      if (!token || !user) {
        return;
      }
      const requestId = threadGate.current.next();
      await Promise.resolve();
      setMessages([]);
      setLoadingThread(true);
      setThreadError(null);
      try {
        const detail = await api.conversations.getAllMessages(token, conversationId);
        if (!threadGate.current.isCurrent(requestId)) {
          return;
        }
        setMessages(detail.messages);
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
    if (!(token && user?.role === 'CUSTOMER')) {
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
    if (!socket || conversations.length === 0) {
      return;
    }
    for (const conversation of conversations) {
      void joinConversation(socket, conversation.id).catch(() => undefined);
    }
  }, [conversations, socket]);

  useEffect(() => {
    if (!socket || !selectedId || !token || !user) {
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
      if (message.conversationId !== conversationId) {
        setPreviews((current) => ({
          ...current,
          [message.conversationId]: {
            latest: message,
            unread: (current[message.conversationId]?.unread ?? 0) + 1,
          },
        }));
        return;
      }
      setMessages((current) => applyIncomingMessage(current, message));
      setPreviews((current) => ({
        ...current,
        [conversationId]: { latest: message, unread: 0 },
      }));
    };
    const onTypingStart = (event: { conversationId: string; userId: string; name: string }) => {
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

    const onReconnect = () => {
      void attach();
    };
    socket.on('connect', onReconnect);

    return () => {
      cancelled = true;
      socket.off('message:new', onNew);
      socket.off('typing:start', onTypingStart);
      socket.off('typing:stop', onTypingStop);
      socket.off('messages:read_receipt', onRead);
      socket.off('connect', onReconnect);
    };
    // Re-bind when the selected conversation or socket identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, selectedId, token, user?.id]);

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
    if (!token || !user || !selectedId || !draft.trim()) {
      return;
    }
    const body = draft.trim();
    const clientMessageId = crypto.randomUUID();
    const optimistic = createOptimisticMessage({
      conversationId: selectedId,
      senderId: user.id,
      body,
      clientMessageId,
    });
    setDraft('');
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
      setDraft(body);
    } finally {
      setSending(false);
    }
  }

  async function handleCreate(input: { subject: string; body: string }) {
    if (!token) {
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await api.conversations.create(token, {
        subject: input.subject,
        initialMessage: {
          body: input.body,
          clientMessageId: crypto.randomUUID(),
        },
      });
      setConversations((current) => upsertConversation(current, created.conversation));
      setMessages(created.message ? [created.message] : []);
      setSelectedId(created.conversation.id);
      setModalOpen(false);
    } catch (caught) {
      setCreateError(userFacingError(caught));
    } finally {
      setCreating(false);
    }
  }

  if (loading) {
    return <CenteredNotice>Checking your session…</CenteredNotice>;
  }

  if (!user || !token) {
    return (
      <main className="px-4 py-10">
        <AuthPanel
          title="Customer Chat"
          subtitle="Sign in as the demo customer to open the seeded billing thread, or register a new account."
        />
      </main>
    );
  }

  if (user.role !== 'CUSTOMER') {
    return (
      <main className="mx-auto max-w-xl px-4 py-16">
        <section className="rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-6">
          <h1 className="text-2xl font-semibold">Customer Chat</h1>
          <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
            This workspace is for customer accounts. You are signed in as {user.role}.
            Switch to the demo customer to send a support request, or open the agent
            inbox instead.
          </p>
          <a
            href="/inbox"
            className="mt-4 inline-flex rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
          >
            Go to Agent Inbox
          </a>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto flex h-[calc(100vh-4.5rem)] max-w-7xl flex-col px-3 py-3 sm:px-6">
      <div className="grid min-h-0 flex-1 overflow-hidden rounded-3xl border border-[var(--line)] bg-[var(--panel)] shadow-sm md:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="flex min-h-0 flex-col border-b border-[var(--line)] md:border-r md:border-b-0">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-3">
            <div>
              <h1 className="font-semibold">Your conversations</h1>
              <p className="text-xs text-[var(--muted)]">Customer chat</p>
            </div>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="rounded-xl bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-white"
            >
              + New Conversation
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {loadingList && conversations.length === 0 ? (
              <p className="px-4 py-6 text-sm text-[var(--muted)]">Loading conversations…</p>
            ) : listError ? (
              <p className="m-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                {listError}
              </p>
            ) : conversations.length === 0 ? (
              <p className="px-4 py-6 text-sm text-[var(--muted)]">
                No conversations yet. Start one to reach an agent.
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
                      selectedId === conversation.id ? 'bg-[var(--accent-soft)]' : 'hover:bg-white'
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

        <section className="flex min-h-0 flex-col">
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
              </div>
              {threadError ? (
                <p className="mx-4 mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
                  {threadError}
                </p>
              ) : null}
              {loadingThread ? (
                <div className="flex flex-1 items-center justify-center text-sm text-[var(--muted)]">
                  Loading messages…
                </div>
              ) : (
                <MessageThread
                  messages={selectedId ? messages : []}
                  currentUser={user}
                  typingName={typingName}
                  emptyLabel="No messages yet. Send the first one below."
                />
              )}
              <Composer
                value={draft}
                onChange={setDraft}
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
                disabled={sending || selected.status === 'RESOLVED'}
                placeholder={
                  selected.status === 'RESOLVED'
                    ? 'This conversation is resolved'
                    : 'Write a message…'
                }
              />
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-[var(--muted)]">
              Select a conversation or start a new one.
            </div>
          )}
        </section>
      </div>
      <NewConversationModal
        open={modalOpen}
        pending={creating}
        error={createError}
        onClose={() => setModalOpen(false)}
        onCreate={handleCreate}
      />
    </main>
  );
}

function CenteredNotice({ children }: { children: string }) {
  return (
    <main className="grid min-h-[50vh] place-items-center text-sm text-[var(--muted)]">
      {children}
    </main>
  );
}
