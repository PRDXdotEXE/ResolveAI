/** @vitest-environment jsdom */

import { afterEach, describe, expect, it } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { WordDiff } from './WordDiff';

afterEach(() => {
  cleanup();
});

describe('WordDiff', () => {
  it('highlights added and removed words', () => {
    render(
      <WordDiff
        before="Refunds are available within 14 days."
        after="Refunds are available within 30 days."
      />,
    );

    expect(screen.getByText('14')).toBeVisible();
    expect(screen.getByText('14').tagName).toBe('DEL');
    expect(screen.getByText('30')).toBeVisible();
    expect(screen.getByText('30').tagName).toBe('INS');
  });
});
