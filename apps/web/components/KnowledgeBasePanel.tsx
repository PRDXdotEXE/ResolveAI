'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { KbDocument } from '@resolveai/shared';
import { api } from '@/lib/api';
import { userFacingError } from '@/lib/errors';
import { formatDateTime, previewText } from '@/lib/format';

export function KnowledgeBasePanel({ token }: { token: string }) {
  const [documents, setDocuments] = useState<KbDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    await Promise.resolve();
    setLoading(true);
    setError(null);
    try {
      const result = await api.kb.list(token);
      setDocuments(result.documents);
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const created = await api.kb.create(token, { title, content });
      setDocuments((current) => [created.document, ...current]);
      setTitle('');
      setContent('');
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(documentId: string) {
    setDeletingId(documentId);
    setError(null);
    try {
      await api.kb.delete(token, documentId);
      setDocuments((current) => current.filter((item) => item.id !== documentId));
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form
        onSubmit={(event) => void handleCreate(event)}
        className="space-y-2 border-b border-[var(--line)] p-4"
      >
        <h3 className="text-sm font-semibold">Add document</h3>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={200}
          placeholder="Document title"
          className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        />
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          required
          rows={4}
          maxLength={100_000}
          placeholder="Policy text the AI can cite"
          className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm outline-none focus:border-[var(--accent)]"
        />
        <button
          type="submit"
          disabled={saving}
          className="rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? 'Adding…' : 'Add Document'}
        </button>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {error ? (
          <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </p>
        ) : null}
        {loading ? (
          <p className="text-sm text-[var(--muted)]">Loading knowledge base…</p>
        ) : documents.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            No documents yet. Add a policy so drafts can cite it.
          </p>
        ) : (
          <ul className="space-y-3">
            {documents.map((document) => (
              <li
                key={document.id}
                className="rounded-2xl border border-[var(--line)] bg-white p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{document.title}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {document.chunkCount} chunk{document.chunkCount === 1 ? '' : 's'} ·{' '}
                      {formatDateTime(document.createdAt)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDelete(document.id)}
                    disabled={deletingId === document.id}
                    className="rounded-lg border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 disabled:opacity-60"
                  >
                    {deletingId === document.id ? 'Deleting…' : 'Delete'}
                  </button>
                </div>
                <p className="mt-2 text-xs leading-5 text-[var(--muted)]">
                  {previewText(document.content, 140)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
