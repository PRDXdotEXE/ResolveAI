'use client';

import { useEffect, useState, type FormEvent } from 'react';

export function NewConversationModal({
  open,
  pending,
  error,
  onClose,
  onCreate,
}: {
  open: boolean;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onCreate: (input: { subject: string; body: string }) => Promise<void>;
}) {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');

  useEffect(() => {
    if (!open) {
      return;
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    await onCreate({ subject, body });
    setSubject('');
    setBody('');
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-slate-900/40 px-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-conversation-title"
        onSubmit={(event) => void handleSubmit(event)}
        className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-card)]"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="new-conversation-title" className="text-lg font-semibold">
              New conversation
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Tell us what you need help with. An agent will pick this up in the inbox.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-2 py-1 text-sm text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]"
          >
            Close
          </button>
        </div>
        <label className="mt-4 block text-sm">
          <span className="mb-1.5 block font-medium">Subject</span>
          <input
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            required
            maxLength={200}
            className="h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm outline-none focus:border-[var(--primary)]"
          />
        </label>
        <label className="mt-3 block text-sm">
          <span className="mb-1.5 block font-medium">First message</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            required
            rows={4}
            maxLength={10_000}
            className="w-full rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--primary)]"
          />
        </label>
        {error ? (
          <p className="mt-3 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
            {error}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-md border border-[var(--border)] bg-white px-3 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending}
            className="h-10 rounded-md bg-[var(--primary-fill)] px-3 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-60"
          >
            {pending ? 'Creating…' : 'Start conversation'}
          </button>
        </div>
      </form>
    </div>
  );
}
