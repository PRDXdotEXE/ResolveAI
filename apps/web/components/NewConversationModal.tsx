'use client';

import { useState, type FormEvent } from 'react';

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
    <div className="fixed inset-0 z-30 grid place-items-center bg-black/30 px-4">
      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="w-full max-w-lg rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">New conversation</h2>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Tell us what you need help with. An agent will pick this up in the inbox.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-[var(--muted)] hover:bg-white"
          >
            Close
          </button>
        </div>
        <label className="mt-4 block text-sm">
          <span className="mb-1 block font-medium">Subject</span>
          <input
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            required
            maxLength={200}
            className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 outline-none focus:border-[var(--accent)]"
          />
        </label>
        <label className="mt-3 block text-sm">
          <span className="mb-1 block font-medium">First message</span>
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            required
            rows={4}
            maxLength={10_000}
            className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 outline-none focus:border-[var(--accent)]"
          />
        </label>
        {error ? (
          <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm font-medium"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={pending}
            className="rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
          >
            {pending ? 'Creating…' : 'Start conversation'}
          </button>
        </div>
      </form>
    </div>
  );
}
