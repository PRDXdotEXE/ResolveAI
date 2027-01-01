/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { LearningDashboard } from './LearningDashboard';

const insights = {
  range: '30d' as const,
  total: 4,
  outcomes: { approved: 2, edited: 1, rejected: 1 },
  rates: { approval: 0.5, edit: 0.25, reject: 0.25 },
  avgEditChangeRatio: 0.4,
  daily: [{ date: '2026-12-30', approved: 2, edited: 1, rejected: 1 }],
  categories: [{ category: 'TONE' as const, count: 1, share: 1 }],
  lessons: [{ lesson: 'Use a warmer tone.', count: 1 }],
  rejectReasons: [{ reason: 'Wrong tone', count: 1 }],
  routing: {
    totalDrafts: 5,
    fastCount: 3,
    strongCount: 2,
    skippedCount: 0,
    fallbackCount: 1,
    fastShare: 0.6,
    strongShare: 0.4,
    fallbackRate: 0.2,
    avgLatencyMs: 42,
    avgFastLatencyMs: 30,
    avgStrongLatencyMs: 60,
  },
};

const example = {
  id: 'ex_1',
  draftId: 'd1',
  conversationId: 'c1',
  customerMessage: 'Can I get a refund?',
  originalDraft: 'Refunds are available within 14 days.',
  sentReply: 'Refunds are available within 30 days.',
  outcome: 'EDITED' as const,
  category: 'WRONG_FACT' as const,
  lesson: 'Use the current refund window.',
  rejectReason: null,
  changeRatio: 0.4,
  active: true,
  labeledAt: '2026-12-30T10:00:00.000Z',
  createdAt: '2026-12-30T10:00:00.000Z',
};

vi.mock('@/lib/api', () => ({
  api: {
    learning: {
      insights: vi.fn(async () => ({ insights })),
      examples: vi.fn(async () => ({ examples: [example], nextCursor: null })),
      updateExample: vi.fn(),
    },
  },
}));

vi.mock('./LearningCharts', () => ({
  LearningCharts: () => <div>Charts</div>,
}));

afterEach(() => {
  cleanup();
});

describe('LearningDashboard', () => {
  it('renders KPI cards from the insights API', async () => {
    render(<LearningDashboard token="token" role="AGENT" />);

    await waitFor(() => {
      expect(screen.getByText('Approval rate')).toBeVisible();
    });
    expect(screen.getByText('50%')).toBeVisible();
    expect(screen.getByText('Edit rate')).toBeVisible();
    expect(screen.getAllByText('25%')).toHaveLength(2);
    expect(screen.getAllByText('40%').length).toBeGreaterThan(0);
    expect(screen.getByText('Use a warmer tone.')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Draft routing' })).toBeVisible();
    expect(screen.getByText('60%')).toBeVisible();
  });

  it('hides the active toggle for agents and shows it for admins', async () => {
    const { rerender } = render(<LearningDashboard token="token" role="AGENT" />);
    await waitFor(() => {
      expect(screen.getAllByText('Wrong fact').length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole('switch')).toBeNull();

    rerender(<LearningDashboard token="token" role="ADMIN" />);
    await waitFor(() => {
      expect(screen.getByRole('switch', { name: 'Deactivate example' })).toBeVisible();
    });
  });
});
