'use client';

import { FileUp, Search, Trash2 } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import type { KbDocument } from '@resolveai/shared';
import { api } from '@/lib/api';
import { userFacingError } from '@/lib/errors';
import { formatDateTime, previewText } from '@/lib/format';
import { documentKind, kbMetrics } from '@/lib/kb-metrics';
import { DocumentPreview } from './DocumentPreview';

const ACCEPTED = '.txt,.md,.markdown,.csv,.json,text/plain,text/markdown';

export function KnowledgeBasePanel({ token }: { token: string }) {
  const [documents, setDocuments] = useState<KbDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [preview, setPreview] = useState<KbDocument | null>(null);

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

  const metrics = useMemo(() => kbMetrics(documents), [documents]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return documents;
    }
    return documents.filter(
      (document) =>
        document.title.toLowerCase().includes(needle) ||
        document.content.toLowerCase().includes(needle),
    );
  }, [documents, query]);

  async function createDocument(
    nextTitle: string,
    nextContent: string,
    sourceType?: 'MANUAL' | 'UPLOAD',
  ) {
    const created = await api.kb.create(token, {
      title: nextTitle,
      content: nextContent,
      sourceType,
    });
    setDocuments((current) => [
      created.document,
      ...current.filter((item) => item.id !== created.document.id),
    ]);
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await createDocument(title, content, 'MANUAL');
      setTitle('');
      setContent('');
      setPasteOpen(false);
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files);
    if (list.length === 0) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      for (const file of list) {
        if (file.size > 100_000) {
          throw new Error(
            `${file.name} is larger than the 100,000 character upload limit.`,
          );
        }
        const text = (await file.text()).trim();
        if (!text) {
          throw new Error(`${file.name} did not contain readable text.`);
        }
        const name = file.name.replace(/\.[^.]+$/, '') || file.name;
        await createDocument(name.slice(0, 200), text.slice(0, 100_000), 'UPLOAD');
      }
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setSaving(false);
    }
  }

  function onDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length > 0) {
      void handleFiles(event.dataTransfer.files);
    }
  }

  async function handleDelete(documentId: string) {
    setDeletingId(documentId);
    setError(null);
    try {
      await api.kb.delete(token, documentId);
      setDocuments((current) => current.filter((item) => item.id !== documentId));
      setPreview((current) => (current?.id === documentId ? null : current));
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold tracking-[0.14em] text-[var(--primary)] uppercase">
            Knowledge
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Knowledge Base</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--text-secondary)]">
            Documents here are what drafts are allowed to cite. Uploads are read in the
            browser and sent as text to the existing knowledge-base API.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPasteOpen(true)}
          className="h-10 rounded-md border border-[var(--border)] bg-white px-3 text-sm font-semibold"
        >
          Paste text
        </button>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Total Documents" value={String(metrics.totalDocuments)} />
        <Metric label="Indexed Documents" value={String(metrics.indexedDocuments)} />
        <Metric label="Total Chunks" value={String(metrics.totalChunks)} />
        <Metric
          label="Last Updated"
          value={metrics.lastUpdated ? formatDateTime(metrics.lastUpdated) : '—'}
        />
      </section>

      <label
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-8 text-center ${
          dragging
            ? 'border-[var(--primary)] bg-[var(--primary-light)]'
            : 'border-[var(--border-strong)] bg-white'
        }`}
      >
        <FileUp className="h-5 w-5 text-[var(--primary)]" strokeWidth={2} aria-hidden />
        <span className="mt-2 text-sm font-semibold">Drop a text file, or browse</span>
        <span className="mt-1 text-xs text-[var(--text-secondary)]">
          .txt, .md, .csv, and .json. The file is read locally, then saved with the
          document API.
        </span>
        <input
          type="file"
          accept={ACCEPTED}
          multiple
          className="sr-only"
          aria-label="Upload knowledge documents"
          onChange={(event) => {
            if (event.target.files) {
              void handleFiles(event.target.files);
              event.target.value = '';
            }
          }}
        />
      </label>

      <form
        id="documents"
        onSubmit={(event) => void handleCreate(event)}
        className="grid gap-3 rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[var(--shadow-sm)] md:grid-cols-[minmax(0,16rem)_minmax(0,1fr)_auto]"
      >
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          required
          maxLength={200}
          placeholder="Document title"
          aria-label="Document title"
          className="h-11 rounded-lg border border-[var(--border)] px-3 text-sm outline-none focus:border-[var(--primary)]"
        />
        <textarea
          value={content}
          onChange={(event) => setContent(event.target.value)}
          required
          rows={3}
          maxLength={100_000}
          placeholder="Policy text the AI can cite"
          aria-label="Policy text the AI can cite"
          className="min-h-11 rounded-lg border border-[var(--border)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)]"
        />
        <button
          type="submit"
          disabled={saving}
          className="h-11 rounded-md bg-[var(--primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-60"
        >
          {saving ? 'Adding…' : 'Add Document'}
        </button>
      </form>

      <section className="rounded-2xl border border-[var(--border)] bg-white shadow-[var(--shadow-sm)]">
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search documents</span>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              aria-hidden
            />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search documents"
              className="h-10 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-tertiary)] pr-3 pl-9 text-sm outline-none focus:border-[var(--primary)] focus:bg-white"
            />
          </label>
        </div>
        {error ? (
          <p className="m-4 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
            {error}
          </p>
        ) : null}
        {loading ? (
          <p className="px-4 py-6 text-sm text-[var(--text-secondary)]">
            Loading knowledge base…
          </p>
        ) : visible.length === 0 ? (
          <p className="px-4 py-6 text-sm text-[var(--text-secondary)]">
            No documents yet. Add a policy so drafts can cite it.
          </p>
        ) : (
          <ul>
            {visible.map((document) => (
              <li
                key={document.id}
                className="grid gap-3 border-t border-[var(--border)] px-4 py-3 md:grid-cols-[minmax(0,1.4fr)_7rem_8rem_9rem_auto] md:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{document.title}</p>
                  <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
                    {previewText(document.content, 120)}
                  </p>
                </div>
                <p className="text-xs font-medium text-[var(--text-secondary)] uppercase">
                  {documentKind(document)}
                </p>
                <p className="text-sm">
                  {document.chunkCount} chunk{document.chunkCount === 1 ? '' : 's'}
                </p>
                <IndexBadge indexed={document.chunkCount > 0} />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPreview(document)}
                    className="h-8 rounded-md border border-[var(--border)] px-2.5 text-xs font-semibold"
                  >
                    Preview
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(document.id)}
                    disabled={deletingId === document.id}
                    className="inline-flex h-8 items-center gap-1 rounded-md border border-[#FECACA] px-2.5 text-xs font-semibold text-[#B91C1C] disabled:opacity-60"
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
                    {deletingId === document.id ? 'Deleting…' : 'Delete'}
                  </button>
                </div>
                <p className="text-xs text-[var(--text-secondary)] md:col-span-5">
                  Updated {formatDateTime(document.updatedAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {pasteOpen ? (
        <div className="fixed inset-0 z-30 grid place-items-center bg-slate-900/40 px-4">
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="paste-doc-title"
            onSubmit={(event) => void handleCreate(event)}
            className="w-full max-w-lg rounded-2xl border border-[var(--border)] bg-white p-5 shadow-[var(--shadow-card)]"
          >
            <h2 id="paste-doc-title" className="text-lg font-semibold">
              Paste a document
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Same save path as the form on this page. Text is stored through the
              knowledge-base API.
            </p>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={200}
              placeholder="Document title"
              className="mt-4 h-11 w-full rounded-lg border border-[var(--border)] px-3 text-sm"
            />
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              required
              rows={6}
              maxLength={100_000}
              placeholder="Policy text the AI can cite"
              className="mt-3 w-full rounded-lg border border-[var(--border)] px-3 py-2 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPasteOpen(false)}
                className="h-10 rounded-md border border-[var(--border)] px-3 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-10 rounded-md bg-[var(--primary)] px-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                {saving ? 'Adding…' : 'Add Document'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      <DocumentPreview
        open={preview !== null}
        title={preview?.title ?? ''}
        body={preview?.content ?? ''}
        meta={
          preview
            ? `${preview.chunkCount} chunks · updated ${formatDateTime(preview.updatedAt)}`
            : null
        }
        onClose={() => setPreview(null)}
      />
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <article className="rounded-xl border border-[var(--border)] bg-white p-4 shadow-[var(--shadow-sm)]">
      <p className="text-[11px] font-semibold tracking-wide text-[var(--text-secondary)] uppercase">
        {label}
      </p>
      <p className="mt-2 text-2xl font-semibold tracking-tight">{value}</p>
    </article>
  );
}

function IndexBadge({ indexed }: { indexed: boolean }) {
  return (
    <span
      className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
        indexed
          ? 'bg-[var(--success-bg)] text-[#047857] ring-[#A7F3D0]'
          : 'bg-[var(--warning-bg)] text-[#B45309] ring-[#FDE68A]'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${indexed ? 'bg-[var(--success)]' : 'bg-[var(--warning)]'}`}
        aria-hidden
      />
      {indexed ? 'Indexed' : 'Not indexed'}
    </span>
  );
}
