'use client';

import { AlertTriangle, Sparkles } from 'lucide-react';
import { useState } from 'react';
import type { AiDraft, DraftCitation } from '@resolveai/shared';
import { confidencePercent } from '@/lib/format';
import { canReviewDraft } from '@/lib/thread-state';
import { DocumentPreview } from './DocumentPreview';
import { DraftStatusBadge } from './StatusBadge';

export function AIDraftCard({
  draft,
  generating,
  acting,
  error,
  staleWarning,
  onGenerate,
  onApprove,
  onEditAndSend,
  onReject,
  onOpenCitation,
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
  onOpenCitation?: (citation: DraftCitation) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [editedBody, setEditedBody] = useState(draft?.draftText ?? '');
  const [localCitation, setLocalCitation] = useState<DraftCitation | null>(null);
  const reviewable = canReviewDraft(draft);
  const percent = confidencePercent(draft?.confidence ?? null);
  const stale = staleWarning || draft?.status === 'STALE';
  const busy = generating || acting;

  return (
    <div className="max-h-[min(24rem,48%)] shrink-0 overflow-y-auto border-t border-[var(--border)] bg-[var(--surface-tertiary)] px-3 py-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onGenerate}
          disabled={generating}
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--primary)] px-3 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] disabled:opacity-60"
        >
          <Sparkles className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
          {generating ? 'Generating draft…' : 'Generate AI Draft'}
        </button>
        {draft ? <DraftStatusBadge status={draft.status} /> : null}
      </div>

      {stale ? (
        <div className="mb-2 rounded-xl border border-[#FDBA74] bg-[#FFF7ED] p-3 text-sm text-[#9A3412]">
          <p className="font-semibold">Stale draft</p>
          <p className="mt-1 leading-5">
            The customer wrote again, so this draft can no longer be sent. Regenerate
            before approving.
          </p>
          <button
            type="button"
            onClick={onGenerate}
            disabled={generating}
            className="mt-2 h-8 rounded-md bg-[#C2410C] px-3 text-xs font-semibold text-white disabled:opacity-60"
          >
            Regenerate Draft
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="mb-2 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
          {error}
        </p>
      ) : null}

      {!draft ? (
        <p className="text-sm text-[var(--text-secondary)]">
          Generate a draft to review citations, confidence, and a suggested reply.
          Nothing is sent until you approve it.
        </p>
      ) : (
        <article className="rounded-xl border border-[var(--ai-border)] bg-[var(--primary-subtle)] p-3">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Sparkles
              className="h-4 w-4 text-[var(--primary)]"
              strokeWidth={2}
              aria-hidden
            />
            <p className="text-sm font-semibold text-[var(--text)]">
              AI Draft
              {percent !== null ? ` · ${percent}% confidence` : ''}
              {` · ${draft.citations.length} citation${draft.citations.length === 1 ? '' : 's'}`}
            </p>
            <GroundingBadge draft={draft} />
          </div>
          {percent !== null ? (
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-white"
              role="meter"
              aria-label="Draft confidence"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-[var(--primary)]"
                style={{ width: `${percent}%` }}
              />
            </div>
          ) : null}

          {draft.needsHuman || draft.refusalReason ? (
            <div className="mt-3 flex gap-2 rounded-lg border border-[#FDE68A] bg-[var(--warning-bg)] p-2.5 text-sm text-[#92400E]">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0"
                strokeWidth={2}
                aria-hidden
              />
              <div>
                <p className="font-semibold">Needs human review</p>
                <p className="mt-0.5 leading-5">
                  {draft.refusalReason ??
                    'Retrieval was weak, so this reply should be checked carefully.'}
                </p>
              </div>
            </div>
          ) : null}

          {editing && reviewable ? (
            <textarea
              value={editedBody}
              onChange={(event) => setEditedBody(event.target.value)}
              rows={6}
              aria-label="Edited reply"
              className="mt-3 w-full rounded-lg border border-[var(--ai-border)] bg-white px-3 py-2 text-sm leading-6 outline-none focus:border-[var(--primary)]"
            />
          ) : (
            <p className="mt-3 rounded-lg border border-[var(--ai-border)] bg-white p-3 text-sm leading-6 whitespace-pre-wrap text-[var(--text)]">
              {draft.finalText ?? draft.draftText}
            </p>
          )}

          <div className="mt-3">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              {draft.citations.length} cited KB sources
            </p>
            {draft.citations.length === 0 ? (
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                No citations on this draft.
              </p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {draft.citations.map((citation) => (
                  <li key={`${citation.chunkId}-${citation.documentTitle}`}>
                    <button
                      type="button"
                      onClick={() => {
                        if (onOpenCitation) {
                          onOpenCitation(citation);
                        } else {
                          setLocalCitation(citation);
                        }
                      }}
                      className="rounded-full border border-[var(--ai-border)] bg-white px-2.5 py-1 text-left text-xs font-medium text-[var(--primary-hover)] hover:bg-[var(--primary-light)]"
                    >
                      {citation.documentTitle}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="sticky bottom-0 z-10 mt-3 grid gap-2 bg-[var(--primary-subtle)] pt-2 sm:grid-cols-3">
            <button
              type="button"
              onClick={onApprove}
              disabled={!reviewable || busy}
              className="h-10 rounded-md bg-[var(--primary)] px-3 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {acting ? 'Sending…' : 'Approve'}
            </button>
            {editing && reviewable ? (
              <button
                type="button"
                onClick={() => onEditAndSend(editedBody)}
                disabled={busy || !editedBody.trim()}
                className="h-10 rounded-md border border-[var(--border)] bg-white px-3 text-sm font-semibold disabled:opacity-50"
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
                disabled={!reviewable || busy}
                className="h-10 rounded-md border border-[var(--border)] bg-white px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
              >
                Edit
              </button>
            )}
            <button
              type="button"
              onClick={onReject}
              disabled={!reviewable || busy}
              className="h-10 rounded-md border border-[#FECACA] bg-white px-3 text-sm font-semibold text-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Reject
            </button>
          </div>
        </article>
      )}

      <DocumentPreview
        open={localCitation !== null}
        title={localCitation?.documentTitle ?? ''}
        body={localCitation?.excerpt ?? ''}
        meta={localCitation ? `Chunk ${localCitation.chunkId}` : null}
        onClose={() => setLocalCitation(null)}
      />
    </div>
  );
}

export function GroundingBadge({ draft }: { draft: AiDraft }) {
  const insufficient = !draft.grounded || Boolean(draft.refusalReason);
  if (!insufficient) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-bg)] px-2 py-0.5 text-[11px] font-semibold text-[#047857] ring-1 ring-[#A7F3D0]">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" aria-hidden />
        Grounded Answer
      </span>
    );
  }
  const severe = !draft.grounded;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ${
        severe
          ? 'bg-[var(--danger-bg)] text-[#B91C1C] ring-[#FECACA]'
          : 'bg-[var(--warning-bg)] text-[#B45309] ring-[#FDE68A]'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${severe ? 'bg-[var(--danger)]' : 'bg-[var(--warning)]'}`}
        aria-hidden
      />
      Insufficient Knowledge
    </span>
  );
}

export { AIDraftCard as DraftInspector };
