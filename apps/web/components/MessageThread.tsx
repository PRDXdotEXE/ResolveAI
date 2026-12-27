'use client';

import { useEffect, useRef } from 'react';
import type { Message, PublicUser } from '@resolveai/shared';
import { formatTime } from '@/lib/format';

export function MessageThread({
  messages,
  currentUser,
  typingName,
  emptyLabel,
}: {
  messages: Message[];
  currentUser: PublicUser;
  typingName: string | null;
  emptyLabel: string;
}) {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, typingName]);

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center px-6 text-sm text-[var(--muted)]">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-6">
      {messages.map((message) => {
        const mine = message.senderId === currentUser.id;
        const pending = message.id.startsWith('pending:');
        return (
          <article
            key={message.id}
            className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[80%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 shadow-sm ${
                mine
                  ? 'rounded-br-md bg-[var(--accent)] text-white'
                  : 'rounded-bl-md border border-[var(--line)] bg-white'
              } ${pending ? 'opacity-70' : ''}`}
            >
              <p className="whitespace-pre-wrap break-words">{message.body}</p>
              <p
                className={`mt-1 text-[11px] ${
                  mine ? 'text-white/75' : 'text-[var(--muted)]'
                }`}
              >
                {pending ? 'Sending…' : formatTime(message.createdAt)}
                {mine && message.readAt ? ' · Read' : ''}
              </p>
            </div>
          </article>
        );
      })}
      {typingName ? (
        <p className="text-xs text-[var(--muted)]">{typingName} is typing…</p>
      ) : null}
      <div ref={endRef} />
    </div>
  );
}
