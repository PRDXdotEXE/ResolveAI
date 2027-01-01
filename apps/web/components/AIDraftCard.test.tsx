/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AiDraft } from '@resolveai/shared';
import { AIDraftCard } from './AIDraftCard';

afterEach(() => {
  cleanup();
});

const draft: AiDraft = {
  id: 'd1',
  conversationId: 'c1',
  triggerMessageId: 'm1',
  draftText:
    'Refunds are available within 14 days [cmy7h64zi00043ge0qvczu9gy].',
  citations: [
    {
      chunkId: 'cmy7h64zi00043ge0qvczu9gy',
      documentTitle: 'Refund Policy',
      excerpt: 'Refunds are available within 14 days.',
    },
  ],
  grounded: true,
  refusalReason: null,
  status: 'PENDING',
  finalText: null,
  latencyMs: 12,
  tokenCost: 0.01,
  confidence: 0.82,
  needsHuman: false,
  editSummary: null,
  reviewedById: null,
  reviewedAt: null,
  createdAt: '2026-12-27T10:05:00.000Z',
  route: {
    chosenTier: 'FAST',
    servedTier: 'FAST',
    model: 'fake-gemini-fast',
    reasons: ['HIGH_RETRIEVAL_CONFIDENCE'],
    fallback: false,
    summary: 'Fast model, high retrieval confidence',
  },
};

describe('AIDraftCard', () => {
  it('shows numbered citation markers and titled source chips', () => {
    render(
      <AIDraftCard
        draft={draft}
        generating={false}
        acting={false}
        error={null}
        onGenerate={() => undefined}
        onApprove={() => undefined}
        onEdit={() => undefined}
        onReject={() => undefined}
      />,
    );

    expect(
      screen.getByText('Refunds are available within 14 days [1].'),
    ).toBeVisible();
    expect(screen.getByRole('button', { name: '[1] Refund Policy' })).toBeVisible();
    expect(screen.queryByText(/cmy7h64zi00043ge0qvczu9gy/)).toBeNull();
    expect(
      screen.getByText('Model: Faster model, strong match to the docs'),
    ).toBeVisible();
  });

  it('asks the parent to edit in the composer', async () => {
    const onEdit = vi.fn();
    const user = userEvent.setup();
    render(
      <AIDraftCard
        draft={draft}
        generating={false}
        acting={false}
        error={null}
        onGenerate={() => undefined}
        onApprove={() => undefined}
        onEdit={onEdit}
        onReject={() => undefined}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText('Edited reply')).toBeNull();
  });

  it('asks for a reject reason before calling onReject', async () => {
    const onReject = vi.fn();
    const user = userEvent.setup();
    render(
      <AIDraftCard
        draft={draft}
        generating={false}
        acting={false}
        error={null}
        onGenerate={() => undefined}
        onApprove={() => undefined}
        onEdit={() => undefined}
        onReject={onReject}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Reject' }));
    expect(onReject).not.toHaveBeenCalled();
    expect(screen.getByText('Why are you rejecting this draft?')).toBeVisible();

    expect(screen.getByRole('button', { name: 'Wrong info' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Wrong tone' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Missing info' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Too long' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Policy issue' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Other' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Wrong tone' }));
    expect(onReject).toHaveBeenCalledTimes(1);
    expect(onReject).toHaveBeenCalledWith('Wrong tone');
  });

  it('shows which past replies informed the draft', () => {
    render(
      <AIDraftCard
        draft={{
          ...draft,
          learnedFrom: [
            {
              id: 'ex1',
              questionSnippet: 'Can I get a refund with my receipt?',
              outcome: 'EDITED',
            },
          ],
        }}
        generating={false}
        acting={false}
        error={null}
        onGenerate={() => undefined}
        onApprove={() => undefined}
        onEdit={() => undefined}
        onReject={() => undefined}
      />,
    );

    expect(
      screen.getByText('Style from 1 past reply an agent already approved'),
    ).toBeVisible();
    expect(
      screen.getByText('Edited: Can I get a refund with my receipt?'),
    ).toBeVisible();
  });

  it('shows a visible error when draft generation fails', () => {
    render(
      <AIDraftCard
        draft={null}
        generating={false}
        acting={false}
        error="The AI draft service could not complete this request."
        onGenerate={() => undefined}
        onApprove={() => undefined}
        onEdit={() => undefined}
        onReject={() => undefined}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The AI draft service could not complete this request.',
    );
    expect(
      screen.getByRole('button', { name: 'Generate AI Draft' }),
    ).toBeVisible();
  });

  it('shows the unavailable fallback and keeps retry available', () => {
    render(
      <AIDraftCard
        draft={null}
        generating={false}
        acting={false}
        unavailable
        error="AI draft unavailable. Reply manually or retry."
        onGenerate={() => undefined}
        onApprove={() => undefined}
        onEdit={() => undefined}
        onReject={() => undefined}
      />,
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'AI draft unavailable. Reply manually or retry.',
    );
    expect(
      screen.getByText(/Reply manually or retry. Nothing is sent to the customer/),
    ).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Retry AI Draft' })).toBeEnabled();
  });
});
