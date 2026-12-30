import { describe, expect, it } from 'vitest';
import { diffWords } from './word-diff';

describe('diffWords', () => {
  it('marks added and removed words between a draft and the sent reply', () => {
    const tokens = diffWords(
      'Refunds are available within 14 days.',
      'Refunds are available within 30 days with a receipt.',
    );
    expect(tokens.some((token) => token.kind === 'same')).toBe(true);
    expect(tokens.some((token) => token.kind === 'removed' && token.text.includes('14'))).toBe(
      true,
    );
    expect(
      tokens.some((token) => token.kind === 'added' && token.text.includes('30')),
    ).toBe(true);
  });
});
