'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Conversation, Message } from '@resolveai/shared';
import { ChevronLeft, CircleCheck } from 'lucide-react';
import { AuthPanel } from '@/components/AuthPanel';
import { useAuth } from '@/components/AuthProvider';
import { Avatar } from '@/components/Avatar';
import { Composer } from '@/components/Composer';
import { ConnectionPill } from '@/components/ConnectionPill';
import { MessageThread } from '@/components/MessageThread';
import { NewConversationModal } from '@/components/NewConversationModal';
import { ConversationStatusBadge } from '@/components/StatusBadge';
import { useResolveSocket } from '@/hooks/useResolveSocket';
import { api } from '@/lib/api';
import {
  readConversationParam,
  withConversationParam,
} from '@/lib/conversation-route';
import { socketUserFacingError, userFacingError } from '@/lib/errors';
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

type PreviewMap = Record<string, { latest: Message | null; unread: number }>;

export default function CustomerChatPage() {
  return (
    <Suspense
      fallback={
        <main className="grid min-h-[50vh] place-items-center text-sm text-[var(--muted)]">
          Loading chat…
        </main>
      }
    >
      <CustomerChatWorkspace />
    </Suspense>
  );
}

function CustomerChatWorkspace() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requestedConversationId = readConversationParam(searchParams);
  const { user, token, loading, switchingDemo } = useAuth();
  const { socket, connection, retry: retrySocket } = useResolveSocket(token);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(
    requestedConversationId,
  );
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
  const [showList, setShowList] = useState(true);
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
          setSelectedId((current) => {
            if (
              requestedConversationId &&
              page.conversations.some(
                (conversation) => conversation.id === requestedConversationId,
              )
            ) {
              return requestedConversationId;
            }
            return current ?? page.conversations[0]?.id ?? null;
          });
        }
        void loadPreviews(page.conversations);
      } catch (caught) {
        setListError(userFacingError(caught));
      } finally {
        setLoadingList(false);
      }
    },
    [loadPreviews, requestedConversationId, token],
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
    queueMicrotask(() => {
      setSelectedId(requestedConversationId);
      setConversations([]);
      setMessages([]);
      setPreviews({});
      setDraft('');
      setNextCursor(null);
    });
    // Reset only when the signed-in identity changes. Conversation URL updates
    // must not wipe the thread the user just opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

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

    const onConversationUpdated = ({
      conversation,
    }: {
      conversation: Conversation;
    }) => {
      setConversations((current) => upsertConversation(current, conversation));
    };

    socket.on('message:new', onNew);
    socket.on('typing:start', onTypingStart);
    socket.on('typing:stop', onTypingStop);
    socket.on('messages:read_receipt', onRead);
    socket.on('conversation:updated', onConversationUpdated);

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
      socket.off('conversation:updated', onConversationUpdated);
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

  if (switchingDemo) {
    return <CenteredNotice>Switching…</CenteredNotice>;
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
    <main className="flex min-h-0 flex-1 bg-[var(--app-bg)]">
      <div className="flex min-h-0 flex-1 overflow-hidden bg-white">
        <aside
          className={`min-h-0 w-full flex-col border-b border-[var(--border)] md:w-[300px] md:shrink-0 md:border-r md:border-b-0 ${
            showList ? 'flex' : 'hidden md:flex'
          }`}
        >
          <div className="border-b border-[var(--border)] px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <h1 className="font-semibold">Your conversations</h1>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="h-10 shrink-0 rounded-md bg-[var(--primary-fill)] px-3 text-xs font-semibold text-white"
              >
                + New Conversation
              </button>
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Write a message. A person reviews every reply.
            </p>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            {loadingList && conversations.length === 0 ? (
              <p className="px-4 py-6 text-sm text-[var(--text-secondary)]">
                Loading conversations…
              </p>
            ) : listError ? (
              <p className="m-3 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
                {listError}
              </p>
            ) : conversations.length === 0 ? (
              <p className="px-4 py-6 text-sm text-[var(--text-secondary)]">
                No conversations yet. Start one to reach an agent.
              </p>
            ) : (
              conversations.map((conversation) => {
                const preview = previews[conversation.id];
                return (
                  <button
                    key={conversation.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(conversation.id);
                      setShowList(false);
                    }}
                    className={`flex w-full gap-3 border-b border-[var(--border)] px-3 py-3 text-left ${
                      selectedId === conversation.id
                        ? 'bg-[var(--primary-light)]'
                        : 'hover:bg-[var(--surface-tertiary)]'
                    }`}
                  >
                    <Avatar label={conversation.subject} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-semibold">
                          {conversation.subject}
                        </span>
                        <ConversationStatusBadge status={conversation.status} />
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-[var(--text-secondary)]">
                        {preview?.latest
                          ? previewText(preview.latest.body)
                          : 'Open to load the latest message'}
                      </span>
                      <span className="mt-1 flex items-center justify-between text-xs text-[var(--text-secondary)]">
                        <span>{formatRelativeTime(conversation.updatedAt)}</span>
                        {preview && preview.unread > 0 ? (
                          <span className="rounded-full bg-[var(--primary-fill)] px-1.5 py-0.5 font-semibold text-white">
                            {preview.unread} unread
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                );
              })
            )}
            {nextCursor ? (
              <button
                type="button"
                onClick={() => void loadConversations(nextCursor)}
                className="m-3 h-10 w-[calc(100%-1.5rem)] rounded-md border border-[var(--border)] bg-white text-sm font-medium"
              >
                Load more
              </button>
            ) : null}
          </div>
        </aside>

        <section
          className={`min-h-0 min-w-0 flex-1 flex-col ${showList ? 'hidden md:flex' : 'flex'}`}
        >
          {selected ? (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-3">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowList(true)}
                    className="grid h-9 w-9 place-items-center rounded-md text-[var(--text-secondary)] md:hidden"
                    aria-label="Back to conversations"
                  >
                    <ChevronLeft className="h-4 w-4" strokeWidth={2} />
                  </button>
                  <div className="min-w-0">
                    <h2 className="truncate font-semibold">{selected.subject}</h2>
                    <div className="mt-1 flex items-center gap-2">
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
              </div>
              {selected.status === 'RESOLVED' ? (
                <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-secondary)] px-4 py-2 text-sm text-[var(--text-secondary)]">
                  <CircleCheck
                    className="h-4 w-4 text-[var(--success)]"
                    strokeWidth={2}
                    aria-hidden
                  />
                  This conversation is resolved. New messages stay closed until it is
                  reopened.
                </div>
              ) : null}
              {threadError ? (
                <p className="mx-4 mt-3 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
                  {threadError}
                </p>
              ) : null}
              {loadingThread ? (
                <div className="flex flex-1 items-center justify-center text-sm text-[var(--text-secondary)]">
                  Loading messages…
                </div>
              ) : (
                <MessageThread
                  messages={selectedId ? messages : []}
                  currentUser={user}
                  typingName={typingName}
                  emptyLabel="No messages yet. Send the first one below."
                  peerLabel="Support"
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
            <div className="flex flex-1 items-center justify-center text-sm text-[var(--text-secondary)]">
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
