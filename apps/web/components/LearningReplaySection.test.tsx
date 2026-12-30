/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LearningReplaySection } from './LearningReplaySection';

const replayRun = {
  id: 'replay_1',
  kind: 'REPLAY' as const,
  promptVersion: 'v3-learning',
  baselinePromptVersion: 'v2',
  chatModel: 'fake-gemini',
  embeddingModel: 'fake-embedding',
  status: 'COMPLETED' as const,
  totalCases: 1,
  offlineDemo: true,
  meanBaselineChange: 0.8,
  meanLearningChange: 0.4,
  medianBaselineChange: 0.8,
  medianLearningChange: 0.4,
  improvedShare: 1,
  editReductionPct: 0.5,
  baselineGroundedness: 0.92,
  learningGroundedness: 0.92,
  groundednessDelta: 0,
  groundingRegressed: false,
  baselineCitationAccuracy: 1,
  learningCitationAccuracy: 1,
  latencyDeltaMs: 4,
  tokenDelta: 20,
  costDeltaUsd: 0.0001,
  estimatedCostUsd: 0.0002,
  createdById: 'admin_1',
  createdAt: '2026-12-30T10:00:00.000Z',
  completedAt: '2026-12-30T10:01:00.000Z',
  results: [
    {
      id: 'replay_case_1',
      runId: 'replay_1',
      exampleId: 'ex_1',
      conversationId: 'c1',
      question: 'Can I get a refund if I still have the receipt?',
      humanReply: 'Yes. Unused items can be refunded within 14 days of delivery.',
      outcome: 'EDITED' as const,
      baselineDraft: 'Thanks for reaching out. I can help with this request.',
      learningDraft:
        'Thanks for reaching out. Customers may request a refund within 14 days of delivery.',
      baselineChangeRatio: 0.8,
      learningChangeRatio: 0.4,
      improved: true,
      baselineGrounded: true,
      learningGrounded: true,
      baselineGroundedness: 0.92,
      learningGroundedness: 0.92,
      baselineCitationCorrect: true,
      learningCitationCorrect: true,
      baselineSimilarity: 0.2,
      learningSimilarity: 0.6,
      baselineLatencyMs: 20,
      learningLatencyMs: 24,
      baselineTokens: 40,
      learningTokens: 60,
      baselineCostUsd: 0.0001,
      learningCostUsd: 0.0001,
      learnedFromIds: ['ex_2'],
      error: null,
    },
  ],
};

vi.mock('@/lib/api', () => ({
  api: {
    evals: {
      listReplayRuns: vi.fn(async () => ({ runs: [replayRun] })),
      getReplayRun: vi.fn(async () => ({ run: replayRun })),
      createReplayRun: vi.fn(async () => ({ run: replayRun })),
    },
  },
}));

vi.mock('./ReplayComparisonChart', () => ({
  ReplayComparisonChart: () => <div>Baseline vs learning change</div>,
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('LearningReplaySection', () => {
  it('renders the headline KPI, offline demo label, and case diffs', async () => {
    const user = userEvent.setup();
    render(<LearningReplaySection token="jwt" role="ADMIN" />);

    expect(
      await screen.findByText('Agents would edit 50% less with learning'),
    ).toBeTruthy();
    expect(screen.getByText(/Offline demo run/)).toBeTruthy();
    expect(screen.getByText('Grounding held')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run learning replay' })).toBeTruthy();

    await user.click(
      screen.getByText('Can I get a refund if I still have the receipt?'),
    );
    expect(await screen.findByText('Baseline draft vs human reply')).toBeTruthy();
    expect(screen.getByText('Learning draft vs human reply')).toBeTruthy();
  });

  it('hides the run button for agents', async () => {
    render(<LearningReplaySection token="jwt" role="AGENT" />);

    expect(
      await screen.findByText('Agents would edit 50% less with learning'),
    ).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Run learning replay' })).toBeNull();
    expect(
      screen.getByText('An admin can start a replay run. Agents can read the latest results.'),
    ).toBeTruthy();
  });
});
