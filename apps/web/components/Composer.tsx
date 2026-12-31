'use client';

import { Send } from 'lucide-react';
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
      className="shrink-0 border-t border-[var(--border)] bg-white p-3"
    >
      <div className="flex items-end gap-2">
        <label className="sr-only" htmlFor="composer-input">
          {placeholder}
        </label>
        <textarea
          id="composer-input"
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
          className="min-h-11 min-w-0 flex-1 resize-none rounded-lg border border-[var(--border)] bg-[var(--surface-tertiary)] px-3 py-2.5 text-base leading-5 text-[var(--text)] outline-none focus:border-[var(--primary)] focus:bg-white disabled:opacity-60 sm:text-sm"
        />
        <button
          type="submit"
          disabled={disabled || !value.trim()}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md bg-[var(--primary-fill)] px-3 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] active:bg-[var(--primary-active)] disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
        >
          <Send className="h-4 w-4" strokeWidth={2} aria-hidden />
          {sendLabel}
        </button>
      </div>
    </form>
  );
}
