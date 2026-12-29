import { describe, expect, it } from 'vitest';
import { chunkText } from './chunk.js';
import {
  groundDraftCitations,
  parseGeminiDraftOutput,
  refusalDraft,
} from './citations.js';
import { stripCitationIds } from './citationText.js';
import { summarizeEdit } from './editDiff.js';
import { hashEmbed } from './fake.js';
import { buildDraftPrompt } from './prompt.js';
import { cosineSimilarity } from './similarity.js';
import { canTransitionDraft } from './transitions.js';

describe('chunkText', () => {
  it('returns no chunks for blank content', () => {
    expect(chunkText('   \n')).toEqual([]);
  });

  it('keeps short documents in a single chunk', () => {
    const chunks = chunkText('Refunds are issued within 14 days.');
    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.content).toContain('Refunds are issued');
  });

  it('creates overlapping chunks that preserve sentence boundaries', () => {
    const sentences = Array.from(
      { length: 12 },
      (_, index) =>
        `Sentence ${index + 1} explains the refund window and the required receipt.`,
    );
    const chunks = chunkText(sentences.join(' '), { chunkSize: 180, overlap: 40 });

    expect(chunks.length).toBeGreaterThan(1);
    for (let index = 1; index < chunks.length; index += 1) {
      const previous = chunks[index - 1]?.content ?? '';
      const current = chunks[index]?.content ?? '';
      const overlap = longestSharedSuffixPrefix(previous, current);
      expect(overlap.length).toBeGreaterThan(10);
    }
    expect(chunks.every((chunk) => chunk.content.length <= 180)).toBe(true);
  });
});

describe('similarity and retrieval helpers', () => {
  it('scores related support text higher than unrelated text', () => {
    const refund = hashEmbed(
      'Customers may request a refund within 14 days of delivery if they still have the original receipt.',
    );
    const query = hashEmbed('Can I get a refund if I still have the receipt?');
    const shipping = hashEmbed(
      'Standard shipping takes five business days and tracking is emailed.',
    );

    expect(cosineSimilarity(query, refund)).toBeGreaterThan(
      cosineSimilarity(query, shipping),
    );
    expect(cosineSimilarity(query, refund)).toBeGreaterThan(0.35);
  });
});

describe('prompt, citations, edits, and draft transitions', () => {
  it('includes retrieved chunk ids in the prompt', () => {
    const prompt = buildDraftPrompt({
      subject: 'Refund',
      messages: [{ role: 'CUSTOMER', body: 'I want a refund' }],
      latestCustomerMessage: 'I want a refund',
      chunks: [
        {
          id: 'chunk_1',
          documentTitle: 'Refund Policy',
          content: 'Refunds are available within 14 days.',
        },
      ],
    });

    expect(prompt).toContain('id=chunk_1');
    expect(prompt).toContain('Refund Policy');
    expect(prompt).toContain('Do not write chunk ids in draftReply');
  });

  it('strips raw chunk ids from customer-facing draft text', () => {
    expect(
      stripCitationIds(
        'Refunds take 14 days [cmy7h64zi00043ge0qvczu9gy].',
        [{ chunkId: 'cmy7h64zi00043ge0qvczu9gy' }],
      ),
    ).toBe('Refunds take 14 days.');
  });

  it('parses structured Gemini JSON and drops fabricated citation ids', () => {
    const parsed = parseGeminiDraftOutput(
      JSON.stringify({
        draftReply: 'You can request a refund within 14 days.',
        citations: [
          {
            chunkId: 'chunk_real',
            documentTitle: 'Refund Policy',
            excerpt: 'within 14 days',
          },
          {
            chunkId: 'chunk_fake',
            documentTitle: 'Invented',
            excerpt: 'not real',
          },
        ],
        confidence: 0.9,
        needsHuman: false,
        refusalReason: null,
      }),
    );

    const grounded = groundDraftCitations(parsed, [
      {
        id: 'chunk_real',
        documentTitle: 'Refund Policy',
        content: 'Refunds are available within 14 days.',
      },
    ]);

    expect(grounded.citations).toHaveLength(1);
    expect(grounded.citations[0]?.chunkId).toBe('chunk_real');
    expect(grounded.grounded).toBe(true);
  });

  it('refuses when every citation id was fabricated', () => {
    const grounded = groundDraftCitations(
      {
        draftReply: 'Made up answer',
        citations: [
          {
            chunkId: 'missing',
            documentTitle: 'Nope',
            excerpt: 'nope',
          },
        ],
        confidence: 0.99,
        needsHuman: false,
      },
      [
        {
          id: 'chunk_real',
          documentTitle: 'Refund Policy',
          content: 'Refunds are available within 14 days.',
        },
      ],
    );

    expect(grounded.needsHuman).toBe(true);
    expect(grounded.citations).toEqual([]);
    expect(grounded.refusalReason).toMatch(/not retrieved/i);
  });

  it('builds a low-confidence refusal draft', () => {
    const draft = refusalDraft('No relevant KB context');
    expect(draft.needsHuman).toBe(true);
    expect(draft.confidence).toBeLessThan(0.35);
    expect(draft.citations).toEqual([]);
  });

  it('summarizes agent edits for later evaluation', () => {
    const summary = summarizeEdit('Refunds take 14 days.', 'Refunds take 10 days.');
    expect(summary.levenshtein).toBeGreaterThan(0);
    expect(summary.changeRatio).toBeGreaterThan(0);
    expect(summary.wordDelta).toBe(0);
  });

  it('allows only PENDING drafts to move to a decided or stale state', () => {
    expect(canTransitionDraft('PENDING', 'APPROVED')).toBe(true);
    expect(canTransitionDraft('PENDING', 'EDITED')).toBe(true);
    expect(canTransitionDraft('PENDING', 'REJECTED')).toBe(true);
    expect(canTransitionDraft('PENDING', 'STALE')).toBe(true);
    expect(canTransitionDraft('STALE', 'APPROVED')).toBe(false);
    expect(canTransitionDraft('APPROVED', 'REJECTED')).toBe(false);
    expect(canTransitionDraft('EDITED', 'APPROVED')).toBe(false);
  });
});

function longestSharedSuffixPrefix(left: string, right: string): string {
  const max = Math.min(left.length, right.length);
  for (let size = max; size > 0; size -= 1) {
    if (right.startsWith(left.slice(left.length - size))) {
      return left.slice(left.length - size);
    }
  }
  return '';
}
