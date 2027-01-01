/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EvalDashboard } from './EvalDashboard';

const evalCase = {
  id: 'case_1',
  name: 'Refund window',
  question: 'Can I get a refund within 14 days?',
  expectedBehavior: 'ANSWER' as const,
  expectedDocTitle: 'Refund Policy',
  expectedKeyPoints: ['14 days'],
  category: 'CORE' as const,
  createdAt: '2026-12-28T10:00:00.000Z',
  updatedAt: '2026-12-28T10:00:00.000Z',
};

const runSummary = {
  id: 'run_1',
  promptVersion: 'v1',
  chatModel: 'gemini-3.5-flash-lite',
  embeddingModel: 'gemini-embedding-001',
  routeMode: 'ROUTER' as const,
  status: 'COMPLETED' as const,
  totalCases: 1,
  scoredCases: 1,
  passedCases: 1,
  failedCases: 0,
  erroredCases: 0,
  avgGroundedness: 0.92,
  avgRelevance: 0.9,
  retrievalRecall: 1,
  citationAccuracy: 1,
  keyPointCoverage: 1,
  refusalAccuracy: 1,
  routeBreakdown: [
    {
      tier: 'FAST' as const,
      totalCases: 1,
      scoredCases: 1,
      passedCases: 1,
      failedCases: 0,
      erroredCases: 0,
      fallbackCount: 0,
      retrievalRecall: 1,
      citationAccuracy: 1,
      keyPointCoverage: 1,
      refusalAccuracy: 1,
      avgLatencyMs: 350,
      estimatedCostUsd: 0.0012,
    },
  ],
  fallbackRate: 0,
  categoryBreakdown: [
    {
      category: 'CORE' as const,
      totalCases: 1,
      scoredCases: 1,
      passedCases: 1,
      failedCases: 0,
      erroredCases: 0,
      retrievalRecall: 1,
      citationAccuracy: 1,
      keyPointCoverage: 1,
      refusalAccuracy: 1,
    },
  ],
  avgLatencyMs: 350,
  p95LatencyMs: 350,
  totalInputTokens: 100,
  totalOutputTokens: 40,
  estimatedCostUsd: 0.0012,
  createdById: 'agent_1',
  createdAt: '2026-12-28T10:00:00.000Z',
  completedAt: '2026-12-28T10:01:00.000Z',
};

const runDetail = {
  ...runSummary,
  results: [
    {
      id: 'result_1',
      runId: 'run_1',
      caseId: 'case_1',
      caseName: 'Refund window',
      question: evalCase.question,
      expectedBehavior: 'ANSWER' as const,
      expectedDocTitle: 'Refund Policy',
      expectedKeyPoints: ['14 days'],
      category: 'CORE' as const,
      draftReply: 'Refunds are available within 14 days with a receipt.',
      shouldRefuse: false,
      confidence: 0.86,
      citations: [
        {
          chunkId: 'chunk_1',
          documentTitle: 'Refund Policy',
          excerpt: 'within 14 days',
        },
      ],
      groundednessScore: 0.92,
      relevanceScore: 0.9,
      citationCorrect: true,
      refusalCorrect: true,
      retrievalRecall: 1,
      keyPointCoverage: 1,
      judgeReasoning: 'The reply stayed grounded in the refund policy.',
      outcome: 'PASSED' as const,
      passed: true,
      latencyMs: 350,
      inputTokens: 100,
      outputTokens: 40,
      estimatedCostUsd: 0.0012,
      error: null,
      errorKind: null,
      routeTier: 'FAST',
      routeModel: 'fake-gemini-fast',
      routeFallback: false,
      routeReasons: ['HIGH_RETRIEVAL_CONFIDENCE'],
    },
  ],
};

vi.mock('@/lib/api', () => ({
  api: {
    evals: {
      listCases: vi.fn(async () => ({ cases: [evalCase] })),
      listRuns: vi.fn(async () => ({ runs: [runSummary] })),
      getRun: vi.fn(async () => ({ run: runDetail })),
      createRun: vi.fn(async () => ({
        run: { ...runDetail, id: 'run_2', promptVersion: 'v2' },
      })),
      createCase: vi.fn(async () => ({
        case: { ...evalCase, id: 'case_2', name: 'Shipping window' },
      })),
      deleteCase: vi.fn(async () => undefined),
      listReplayRuns: vi.fn(async () => ({ runs: [] })),
      getReplayRun: vi.fn(async () => ({ run: null })),
      createReplayRun: vi.fn(async () => ({ run: null })),
    },
  },
}));

vi.mock('./AuthProvider', () => ({
  useAuth: () => ({ user: { role: 'AGENT' } }),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('EvalDashboard', () => {
  it('renders KPI cards, run history, and golden cases', async () => {
    render(<EvalDashboard token="jwt-token" />);

    expect(await screen.findByRole('heading', { name: 'Evaluations' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Run Evaluations' })).toBeTruthy();
    expect(await screen.findByText('Pass Rate')).toBeTruthy();
    expect(screen.getByText('Retrieval Recall')).toBeTruthy();
    expect(screen.getByText('Key-point Coverage')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Per-route breakdown' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Per-category breakdown' })).toBeTruthy();
    expect(screen.getAllByText('100%').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Refund window').length).toBeGreaterThan(0);
    expect(screen.getByText('Run history')).toBeTruthy();
  });

  it('runs an evaluation and expands a per-case row', async () => {
    const user = userEvent.setup();
    render(<EvalDashboard token="jwt-token" />);

    await screen.findAllByText('Refund window');
    await user.clear(screen.getByLabelText('Prompt version'));
    await user.type(screen.getByLabelText('Prompt version'), 'v2');
    await user.click(screen.getByRole('button', { name: 'Run Evaluations' }));

    await waitFor(() => {
      expect(screen.getByDisplayValue('v2')).toBeTruthy();
    });

    const caseCells = screen.getAllByText('Refund window');
    await user.click(caseCells[0]!);
    expect(
      await screen.findByText('The reply stayed grounded in the refund policy.'),
    ).toBeTruthy();
    expect(
      screen.getByText('Refunds are available within 14 days with a receipt.'),
    ).toBeTruthy();
  });
});
