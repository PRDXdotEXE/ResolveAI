'use client';

import { Check, CheckCheck } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Message, PublicUser } from '@resolveai/shared';
import { stripCitationIds } from '@/lib/citation-text';
import { formatTime } from '@/lib/format';
import { Avatar } from './Avatar';

export function MessageThread({
  messages,
  currentUser,
  typingName,
  emptyLabel,
  peerLabel = 'Customer',
}: {
  messages: Message[];
  currentUser: PublicUser;
  typingName: string | null;
  emptyLabel: string;
  peerLabel?: string;
}) {
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, typingName]);

  if (messages.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center px-6 text-sm text-[var(--text-secondary)]">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
      {messages.map((message) => {
        const mine = message.senderId === currentUser.id;
        const pending = message.id.startsWith('pending:');
        return (
          <article
            key={message.id}
            className={`flex items-end gap-2 ${mine ? 'justify-end' : 'justify-start'}`}
          >
            {mine ? null : <Avatar label={peerLabel} size={28} />}
            <div
              className={`max-w-[min(80%,34rem)] rounded-xl px-3.5 py-2.5 text-sm leading-6 shadow-[var(--shadow-sm)] ${
                mine
                  ? 'rounded-br-md bg-[var(--primary-fill)] text-white'
                  : 'rounded-bl-md border border-[var(--border)] bg-white text-[var(--text)]'
              } ${pending ? 'opacity-70' : ''}`}
            >
              <p className="whitespace-pre-wrap break-words">
                {stripCitationIds(message.body)}
              </p>
              <p
                className={`mt-1 flex items-center justify-end gap-1 text-[11px] ${
                  mine ? 'text-white/80' : 'text-[var(--text-secondary)]'
                }`}
              >
                <span>{pending ? 'Sending…' : formatTime(message.createdAt)}</span>
                {mine && !pending ? (
                  <span className="inline-flex items-center gap-0.5">
                    {message.readAt ? (
                      <CheckCheck
                        className="h-3.5 w-3.5"
                        strokeWidth={2.25}
                        aria-hidden
                      />
                    ) : (
                      <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden />
                    )}
                    {message.readAt ? 'Read' : 'Sent'}
                  </span>
                ) : null}
              </p>
            </div>
          </article>
        );
      })}
      {typingName ? (
        <p className="pl-9 text-xs text-[var(--text-secondary)]">
          {typingName} is typing…
        </p>
      ) : null}
      <div ref={endRef} />
    </div>
  );
}
