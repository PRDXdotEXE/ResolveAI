'use client';

import { useState } from 'react';
import type { AiDraft } from '@resolveai/shared';
import { confidencePercent } from '@/lib/format';
import { canReviewDraft } from '@/lib/thread-state';
import { DraftStatusBadge } from './StatusBadge';

export function DraftInspector({
  draft,
  generating,
  acting,
  error,
  staleWarning,
  onGenerate,
  onApprove,
  onEditAndSend,
  onReject,
}: {
  draft: AiDraft | null;
  generating: boolean;
  acting: boolean;
  error: string | null;
  staleWarning: boolean;
  onGenerate: () => void;
  onApprove: () => void;
  onEditAndSend: (editedBody: string) => void;
  onReject: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editedBody, setEditedBody] = useState(draft?.draftText ?? '');
  const [sourcesOpen, setSourcesOpen] = useState(true);
  const reviewable = canReviewDraft(draft);
  const percent = confidencePercent(draft?.confidence ?? null);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
      <button
        type="button"
        onClick={onGenerate}
        disabled={generating}
        className="rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60"
      >
        {generating ? 'Generating draft…' : 'Generate AI Draft'}
      </button>

      {staleWarning || draft?.status === 'STALE' ? (
        <div className="mt-3 rounded-2xl border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900">
          <p className="font-semibold">Stale draft</p>
          <p className="mt-1 leading-5">
            The customer wrote again, so this draft can no longer be sent. Regenerate
            before approving.
          </p>
          <button
            type="button"
            onClick={onGenerate}
            disabled={generating}
            className="mt-2 rounded-lg bg-orange-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
          >
            Regenerate Draft
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>
      ) : null}

      {!draft ? (
        <p className="mt-4 text-sm text-[var(--muted)]">
          Generate a draft to review citations, confidence, and a suggested reply.
        </p>
      ) : (
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <DraftStatusBadge status={draft.status} />
            {percent !== null ? (
              <span className="text-xs font-semibold text-[var(--muted)]">
                {percent}% confidence
              </span>
            ) : null}
          </div>
          {percent !== null ? (
            <div className="h-2 overflow-hidden rounded-full bg-stone-200">
              <div
                className="h-full rounded-full bg-[var(--accent)]"
                style={{ width: `${percent}%` }}
              />
            </div>
          ) : null}

          {draft.needsHuman || draft.refusalReason ? (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
              <p className="font-semibold">Needs human review</p>
              <p className="mt-1 leading-5">
                {draft.refusalReason ??
                  'Retrieval was weak, so this reply should be checked carefully.'}
              </p>
            </div>
          ) : (
            <p className="text-xs font-medium text-emerald-800">
              Grounded in cited knowledge-base sources
            </p>
          )}

          {editing && reviewable ? (
            <textarea
              value={editedBody}
              onChange={(event) => setEditedBody(event.target.value)}
              rows={8}
              className="w-full rounded-2xl border border-[var(--line)] bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-[var(--accent)]"
            />
          ) : (
            <p className="whitespace-pre-wrap rounded-2xl border border-[var(--line)] bg-white p-3 text-sm leading-6">
              {draft.finalText ?? draft.draftText}
            </p>
          )}

          <div>
            <button
              type="button"
              onClick={() => setSourcesOpen((open) => !open)}
              className="text-sm font-semibold text-[var(--accent-strong)]"
            >
              {sourcesOpen ? 'Hide' : 'Show'} cited KB sources ({draft.citations.length})
            </button>
            {sourcesOpen ? (
              draft.citations.length === 0 ? (
                <p className="mt-2 text-xs text-[var(--muted)]">No citations on this draft.</p>
              ) : (
                <ul className="mt-2 space-y-2">
                  {draft.citations.map((citation) => (
                    <li
                      key={`${citation.chunkId}-${citation.documentTitle}`}
                      className="rounded-xl border border-[var(--line)] bg-white p-3"
                    >
                      <p className="text-xs font-semibold">{citation.documentTitle}</p>
                      <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
                        {citation.excerpt}
                      </p>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </div>

          <div className="grid gap-2">
            <button
              type="button"
              onClick={onApprove}
              disabled={!reviewable || acting}
              className="rounded-xl bg-[var(--accent)] px-3 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              Approve & Send
            </button>
            {editing && reviewable ? (
              <button
                type="button"
                onClick={() => onEditAndSend(editedBody)}
                disabled={acting || !editedBody.trim()}
                className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50"
              >
                Send edited reply
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditedBody(draft.draftText);
                  setEditing(true);
                }}
                disabled={!reviewable || acting}
                className="rounded-xl border border-[var(--line)] bg-white px-3 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Edit & Send
              </button>
            )}
            <button
              type="button"
              onClick={onReject}
              disabled={!reviewable || acting}
              className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-sm font-semibold text-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Reject
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
