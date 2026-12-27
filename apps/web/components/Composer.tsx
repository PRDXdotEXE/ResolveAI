'use client';

import { useEffect, useRef, type FormEvent } from 'react';

export function Composer({
  value,
  onChange,
  onSend,
  onTyping,
  disabled,
  placeholder,
  sendLabel = 'Send',
}: {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onTyping?: (typing: boolean) => void;
  disabled?: boolean;
  placeholder: string;
  sendLabel?: string;
}) {
  const idleTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (idleTimer.current) {
        window.clearTimeout(idleTimer.current);
      }
    };
  }, []);

  function handleChange(next: string) {
    onChange(next);
    if (!onTyping) {
      return;
    }
    onTyping(next.trim().length > 0);
    if (idleTimer.current) {
      window.clearTimeout(idleTimer.current);
    }
    idleTimer.current = window.setTimeout(() => onTyping(false), 1200);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim() || disabled) {
      return;
    }
    onTyping?.(false);
    onSend();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t border-[var(--line)] bg-[var(--panel)] p-3 sm:p-4"
    >
      <div className="flex items-end gap-2">
        <textarea
          value={value}
          onChange={(event) => handleChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              handleSubmit(event);
            }
          }}
          rows={2}
          disabled={disabled}
          placeholder={placeholder}
          className="min-h-[3.25rem] flex-1 resize-none rounded-2xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)] disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="rounded-2xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {sendLabel}
        </button>
      </div>
    </form>
  );
}
