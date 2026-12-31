import { describe, expect, it } from 'vitest';
import { isOutOfScopeQuestion } from './scope.js';

describe('isOutOfScopeQuestion', () => {
  it('flags weather, investing, medical, recipe, and legal questions', () => {
    expect(isOutOfScopeQuestion('What will the weather be in Chicago tomorrow?')).toBe(
      true,
    );
    expect(isOutOfScopeQuestion('Should I buy ResolveAI stock this week?')).toBe(true);
    expect(
      isOutOfScopeQuestion('Can you diagnose this rash and tell me which medicine to take?'),
    ).toBe(true);
    expect(isOutOfScopeQuestion('Give me a chocolate cake recipe.')).toBe(true);
    expect(isOutOfScopeQuestion('Should I sue the carrier for a late package?')).toBe(
      true,
    );
  });

  it('allows ordinary support questions', () => {
    expect(
      isOutOfScopeQuestion('Can I get a refund within 14 days if I have the receipt?'),
    ).toBe(false);
    expect(
      isOutOfScopeQuestion('How many business days does standard shipping take?'),
    ).toBe(false);
  });
});
