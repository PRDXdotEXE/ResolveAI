import { describe, expect, it } from 'vitest';
import {
  citationChipLabel,
  formatDraftCitationMarkers,
  stripCitationIds,
} from './citation-text';

const citations = [
  {
    chunkId: 'cmy7h64zi00043ge0qvczu9gy',
    documentTitle: 'Refund Policy',
  },
  {
    chunkId: 'cmy7h652k00053ge0e2qu4pss',
    documentTitle: 'Refund Policy',
  },
];

describe('citation text helpers', () => {
  it('renders raw chunk ids as numbered markers that match the source chips', () => {
    const text =
      'Refunds are available within 14 days [cmy7h64zi00043ge0qvczu9gy]. Final sale items are excluded [cmy7h652k00053ge0e2qu4pss].';

    expect(formatDraftCitationMarkers(text, citations)).toBe(
      'Refunds are available within 14 days [1]. Final sale items are excluded [2].',
    );
    expect(citationChipLabel(citations[0]!, citations)).toBe('[1] Refund Policy');
    expect(citationChipLabel(citations[1]!, citations)).toBe('[2] Refund Policy');
  });

  it('strips raw chunk ids from customer-facing reply text', () => {
    const text =
      'Refunds are available within 14 days [cmy7h64zi00043ge0qvczu9gy]. Please keep your receipt.';

    expect(stripCitationIds(text, citations)).toBe(
      'Refunds are available within 14 days. Please keep your receipt.',
    );
    expect(stripCitationIds(text, citations)).not.toContain('cmy7h64zi00043ge0qvczu9gy');
  });
});
