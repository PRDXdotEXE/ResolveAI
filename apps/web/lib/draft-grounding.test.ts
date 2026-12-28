import { describe, expect, it } from 'vitest';
import { isDraftGrounded } from './draft-grounding';

describe('isDraftGrounded', () => {
  it('treats a cited draft as grounded even when a person still needs to review it', () => {
    expect(
      isDraftGrounded({
        citations: [
          {
            chunkId: 'chunk_billing',
            documentTitle: 'Account & Billing Support',
            excerpt: 'Invoices are available in the billing portal.',
          },
        ],
      }),
    ).toBe(true);
  });

  it('treats a draft with no citations as insufficient knowledge', () => {
    expect(isDraftGrounded({ citations: [] })).toBe(false);
  });
});
