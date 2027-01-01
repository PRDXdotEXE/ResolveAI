'use client';

import { AlertTriangle } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  RejectReasonPresetSchema,
  type AiDraft,
  type DraftCitation,
  type RejectReasonPreset,
} from '@resolveai/shared';
import {
  citationChipLabel,
  formatDraftCitationMarkers,
} from '@/lib/citation-text';
import { isDraftGrounded } from '@/lib/draft-grounding';
import { confidencePercent } from '@/lib/format';
import { canReviewDraft } from '@/lib/thread-state';
import { DocumentPreview } from './DocumentPreview';
import { DraftStatusBadge } from './StatusBadge';

export function AIDraftCard({
  draft,
  generating,
  acting,
  error,
  unavailable = false,
  onGenerate,
  onApprove,
  onEdit,
  onReject,
  onOpenCitation,
}: {
  draft: AiDraft | null;
  generating: boolean;
  acting: boolean;
  error: string | null;
  unavailable?: boolean;
  onGenerate: () => void;
  onApprove: () => void;
  onEdit: () => void;
  onReject: (reason: RejectReasonPreset) => void;
  onOpenCitation?: (citation: DraftCitation) => void;
}) {
  const [localCitation, setLocalCitation] = useState<DraftCitation | null>(null);
  const [pickingRejectReason, setPickingRejectReason] = useState(false);
  const rejectPickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (pickingRejectReason) {
      rejectPickerRef.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [pickingRejectReason]);
  const reviewable = canReviewDraft(draft);
  const percent = confidencePercent(draft?.confidence ?? null);
  const busy = generating || acting;
  const displayText = draft
    ? formatDraftCitationMarkers(draft.draftText, draft.citations)
    : '';

  return (
    <div className="flex max-h-[min(34rem,62%)] shrink-0 flex-col border-t border-[var(--border)] bg-white">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
      <div className="mb-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onGenerate}
          disabled={generating}
          className={`inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm font-semibold disabled:opacity-60 ${
            draft
              ? 'border border-[var(--border)] bg-white text-[var(--text)] hover:bg-[var(--surface-secondary)]'
              : 'bg-[var(--primary-fill)] text-white hover:bg-[var(--primary-hover)]'
          }`}
        >
          {generating
            ? 'Generating draft…'
            : unavailable
              ? 'Retry AI Draft'
              : 'Generate AI Draft'}
        </button>
        {draft ? <DraftStatusBadge status={draft.status} /> : null}
      </div>

      {error && !unavailable ? (
        <p
          role="alert"
          className="mb-2 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]"
        >
          {error}
        </p>
      ) : null}

      {unavailable ? (
        <p
          role="status"
          className="rounded-lg border border-[var(--border)] bg-white px-3 py-2 text-sm leading-6 text-[var(--text)]"
        >
          AI draft unavailable. Reply manually or retry. Nothing is sent to the
          customer until you write and send a reply.
        </p>
      ) : !draft ? (
        <p className="text-sm leading-6 text-[var(--text-secondary)]">
          Generate a suggested reply. You can check the sources, then approve, edit, or
          reject it. Nothing is sent until you approve.
        </p>
      ) : (
        <article className="rounded-lg border border-[var(--border)] bg-[var(--primary-subtle)] p-4">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <p className="text-sm font-semibold text-[var(--text)]">
              Suggested reply
              {percent !== null ? ` · ${percent}% confidence` : ''}
            </p>
            <GroundingBadge draft={draft} />
            {draft.route ? <RouteChip route={draft.route} /> : null}
          </div>
          <p className="mt-1 text-xs leading-5 text-[var(--text-secondary)]">
            Confidence is how sure the model is. Sources are the documents this reply
            used.
          </p>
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

          {draft.learnedFrom && draft.learnedFrom.length > 0 ? (
            <div className="mt-3 rounded-lg border border-[var(--ai-border)] bg-white p-2.5">
              <p className="text-xs font-semibold text-[var(--text)]">
                Style from {draft.learnedFrom.length} past{' '}
                {draft.learnedFrom.length === 1 ? 'reply' : 'replies'} an agent already
                approved
              </p>
              <ul className="mt-1.5 space-y-1">
                {draft.learnedFrom.map((example) => (
                  <li
                    key={example.id}
                    className="text-xs leading-5 text-[var(--text-secondary)]"
                  >
                    {example.outcome === 'EDITED' ? 'Edited' : 'Approved'}:{' '}
                    {example.questionSnippet}
                  </li>
                ))}
              </ul>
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

          <div className="mt-3">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              {draft.citations.length}{' '}
              {draft.citations.length === 1 ? 'source' : 'sources'} from your
              knowledge base
            </p>
            {draft.citations.length === 0 ? (
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                No sources on this draft.
              </p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {draft.citations.map((citation, index) => (
                  <li key={`${citation.chunkId}-${citation.documentTitle}-${index}`}>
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
                      {citationChipLabel(citation, draft.citations)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="mt-3 rounded-lg border border-[var(--ai-border)] bg-white p-3 text-sm leading-6 whitespace-pre-wrap text-[var(--text)]">
            {displayText}
          </p>
        </article>
      )}
      </div>

      {draft ? (
        <div className="border-t border-[var(--border)] bg-white px-4 py-3">
          <div className="grid gap-2">
            <button
              type="button"
              onClick={onApprove}
              disabled={!reviewable || busy}
              className="h-10 rounded-md bg-[var(--primary-fill)] px-3 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {acting ? 'Sending…' : 'Approve and send'}
            </button>
            <button
              type="button"
              onClick={onEdit}
              disabled={!reviewable || busy}
              className="h-10 rounded-md border border-[var(--border)] bg-white px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => setPickingRejectReason(true)}
              disabled={!reviewable || busy}
              className="h-10 rounded-md border border-[#FECACA] bg-white px-3 text-sm font-semibold text-[#B91C1C] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Reject
            </button>
          </div>
          {pickingRejectReason ? (
            <div
              ref={rejectPickerRef}
              className="mt-3 rounded-lg border border-[#FECACA] bg-white p-3"
            >
              <p className="text-xs font-semibold text-[var(--text)]">
                Why are you rejecting this draft?
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {RejectReasonPresetSchema.options.map((reason) => (
                  <button
                    key={reason}
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPickingRejectReason(false);
                      onReject(reason);
                    }}
                    className="rounded-full border border-[#FECACA] bg-[var(--danger-bg)] px-2.5 py-1 text-xs font-medium text-[#B91C1C] disabled:opacity-50"
                  >
                    {reason}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setPickingRejectReason(false)}
                className="mt-2 text-xs font-medium text-[var(--text-secondary)]"
              >
                Cancel
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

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

function plainRouteSummary(summary: string): string {
  return summary
    .replace(/Fast model/gi, 'Faster model')
    .replace(/Strong model/gi, 'Stronger model')
    .replace(/high retrieval confidence/gi, 'strong match to the docs')
    .replace(/low retrieval confidence/gi, 'weak match to the docs');
}

export function RouteChip({
  route,
}: {
  route: NonNullable<AiDraft['route']>;
}) {
  return (
    <span
      className="inline-flex max-w-full items-center rounded-full bg-white px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)] ring-1 ring-[var(--ai-border)]"
      title="Which model wrote this draft, and why"
    >
      Model: {plainRouteSummary(route.summary)}
    </span>
  );
}

export function GroundingBadge({
  draft,
  groundedLabel = 'Based on your docs',
}: {
  draft: AiDraft;
  groundedLabel?: string;
}) {
  if (isDraftGrounded(draft)) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-bg)] px-2 py-0.5 text-xs font-semibold text-[#1f7a4d] ring-1 ring-[#b7dcc6]">
        <span className="h-1.5 w-1.5 rounded-full bg-[var(--success)]" aria-hidden />
        {groundedLabel}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--danger-bg)] px-2 py-0.5 text-xs font-semibold text-[#b42318] ring-1 ring-[#f0c2be]">
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--danger)]" aria-hidden />
      Not enough in the docs
    </span>
  );
}

export { AIDraftCard as DraftInspector };
