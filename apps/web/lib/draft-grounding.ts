import type { AiDraft } from '@resolveai/shared';

/** Grounding is about cited knowledge-base sources, not the human-review flag. */
export function isDraftGrounded(
  draft: Pick<AiDraft, 'citations'>,
): boolean {
  return draft.citations.length > 0;
}
