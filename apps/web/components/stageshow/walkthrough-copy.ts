export const CUSTOMER_LINE = 'I was charged twice for my invoice.';
export const DRAFT_ORIGINAL =
  'Thanks for reaching out. Duplicate charges are refunded after we confirm the second payment. I can start that review for you.';
export const DRAFT_EDITED =
  'Sorry for the trouble. Duplicate charges are refunded after we confirm the second payment. I can start that review for you.';
export const EDIT_FROM = 'Thanks for reaching out.';
export const EDIT_TO = 'Sorry for the trouble.';
export const SOURCE_TITLE = 'Account & Billing Support';
export const SOURCE_PASSAGE =
  'If a customer was charged twice, confirm both payments and refund the duplicate.';
export const MODEL_CHIP = 'Fast model, high retrieval confidence';
export const LEARN_NOTE =
  'Your edit is saved so future drafts learn your tone.';
export const PAYOFF = 'Resolved in 40 seconds. A human approved every word.';

export const CHAPTERS = [
  {
    id: 1,
    key: 'arrive',
    caption: 'A customer writes in.',
    hint: 'Click the conversation',
    hotspot: 'conversation',
  },
  {
    id: 2,
    key: 'draft',
    caption: 'ResolveAI drafts a reply from your docs.',
    hint: 'Click Generate AI Draft',
    hotspot: 'generate',
  },
  {
    id: 3,
    key: 'cite',
    caption: 'Check the source behind the answer.',
    hint: 'Click citation [1]',
    hotspot: 'citation',
  },
  {
    id: 4,
    key: 'edit',
    caption: 'Make the reply sound like you.',
    hint: 'Click Edit',
    hotspot: 'edit',
  },
  {
    id: 5,
    key: 'send',
    caption: 'Approve it. Nothing sends until you do.',
    hint: 'Click Approve and send',
    hotspot: 'approve',
  },
] as const;

export type ChapterNumber = 1 | 2 | 3 | 4 | 5;
export type Hotspot = (typeof CHAPTERS)[number]['hotspot'];

export function chapterMeta(chapter: ChapterNumber) {
  return CHAPTERS[chapter - 1]!;
}

export const DRAFT_WORDS = DRAFT_ORIGINAL.split(' ').length;
export const EDITED_WORDS = DRAFT_EDITED.split(' ').length;
