import type { AiDraftStatus } from '@resolveai/shared';

const PENDING_TRANSITIONS: ReadonlySet<AiDraftStatus> = new Set([
  'APPROVED',
  'EDITED',
  'REJECTED',
  'STALE',
]);

export function canTransitionDraft(
  from: AiDraftStatus,
  to: AiDraftStatus,
): boolean {
  return from === 'PENDING' && PENDING_TRANSITIONS.has(to);
}

export function assertPendingDraft(status: AiDraftStatus): void {
  if (status !== 'PENDING') {
    const error = new Error(
      `Draft cannot transition from ${status}; only PENDING drafts can be reviewed`,
    );
    (error as Error & { code: string }).code = 'DRAFT_NOT_PENDING';
    throw error;
  }
}
