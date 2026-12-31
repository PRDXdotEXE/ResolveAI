import '../loadEnv.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { executeEvalRun } from '../lib/evals.js';
import { checkEvalThresholds } from '../lib/evals/thresholds.js';
import { createFakeAiRuntime } from '../lib/rag/fake.js';
import { isOfflineDemoRuntime } from '../lib/evals/replayMetrics.js';
import { createDefaultAiRuntime } from '../lib/rag/runtime.js';
import type { RouteMode } from '@resolveai/shared';

type CliOptions = {
  ci: boolean;
  live: boolean;
  compare: boolean;
  routeMode: RouteMode;
};

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2));
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is required to run evaluations');
  }

  if (options.ci) {
    process.env.LEARNING_ENABLED = 'false';
  }

  const adapter = new PrismaPg({ connectionString });
  const db = new PrismaClient({ adapter });

  try {
    const agent = await db.user.findUnique({
      where: { email: 'alex@resolveai.demo' },
    });
    if (!agent) {
      throw new Error('Seed the database before running evals (missing demo agent).');
    }

    const ai = options.ci
      ? createFakeAiRuntime({
          chatModel: 'fake-gemini',
          embeddingModel: 'fake-embedding',
        })
      : createDefaultAiRuntime();

    const modes: RouteMode[] = options.compare
      ? ['ROUTER', 'STRONG', 'FAST']
      : [options.routeMode];
    const runs = [];
    for (const routeMode of modes) {
      const run = await executeEvalRun(db, ai, agent, {
        promptVersion: options.ci ? 'ci-deterministic' : 'v3-learning',
        routeMode,
      });
      printReport(run, options, routeMode);
      runs.push(run);
    }

    if (options.compare) {
      printComparison(runs);
    }

    if (options.ci) {
      const gate = checkEvalThresholds(runs[0]!);
      if (!gate.ok) {
        for (const failure of gate.failures) {
          console.error(`CI eval gate failed: ${failure}`);
        }
        process.exitCode = 1;
        return;
      }
      console.log('CI eval gate passed.');
    }
  } finally {
    await db.$disconnect();
  }
}

function parseArgs(argv: string[]): CliOptions {
  const routeFlag = argv.find((arg) => arg.startsWith('--route='));
  const routeValue = routeFlag?.slice('--route='.length).toUpperCase();
  const routeMode: RouteMode =
    routeValue === 'FAST' || routeValue === 'STRONG' || routeValue === 'ROUTER'
      ? routeValue
      : 'ROUTER';
  return {
    ci: argv.includes('--ci'),
    live: argv.includes('--live'),
    compare: argv.includes('--compare'),
    routeMode,
  };
}

function printReport(
  run: Awaited<ReturnType<typeof executeEvalRun>>,
  options: CliOptions,
  routeMode: RouteMode,
): void {
  const runtimeLabel = isOfflineDemoRuntime({
    chatModel: run.chatModel.includes('fake-') ? 'fake-gemini' : run.chatModel,
    embeddingModel: run.embeddingModel,
  })
    ? 'fake-runtime'
    : 'gemini';
  console.log(
    `ResolveAI eval report (${runtimeLabel}${options.ci ? ', CI tier' : ''}, route ${routeMode})`,
  );
  console.log(`run: ${run.id}`);
  console.log(`prompt: ${run.promptVersion}`);
  console.log(`models: ${run.chatModel} / ${run.embeddingModel}`);
  console.log(
    `cases: ${run.totalCases} total, ${run.scoredCases} scored, ${run.passedCases} passed, ${run.failedCases} failed, ${run.erroredCases} errored`,
  );
  console.log(`pass rate (scored only): ${formatRatio(run.passedCases, run.scoredCases)}`);
  console.log(`retrieval recall@k: ${formatMetric(run.retrievalRecall)}`);
  console.log(`citation accuracy: ${formatMetric(run.citationAccuracy)}`);
  console.log(`key-point coverage: ${formatMetric(run.keyPointCoverage)}`);
  console.log(`refusal correctness: ${formatMetric(run.refusalAccuracy)}`);
  console.log(`groundedness: ${formatMetric(run.avgGroundedness)}`);
  console.log(`relevance: ${formatMetric(run.avgRelevance)}`);
  console.log(`avg latency: ${formatMetric(run.avgLatencyMs)} ms`);
  console.log(`estimated cost USD: ${run.estimatedCostUsd.toFixed(6)}`);
  console.log(`fallback rate: ${formatMetric(run.fallbackRate)}`);
  console.log('per-category:');
  for (const row of run.categoryBreakdown) {
    console.log(
      `  ${row.category}: ${row.passedCases}/${row.scoredCases} passed, ${row.erroredCases} errored, retrieval ${formatMetric(row.retrievalRecall)}, citation ${formatMetric(row.citationAccuracy)}, key points ${formatMetric(row.keyPointCoverage)}, refusal ${formatMetric(row.refusalAccuracy)}`,
    );
  }
  if (run.routeBreakdown.length > 0) {
    console.log('per-route:');
    for (const row of run.routeBreakdown) {
      console.log(
        `  ${row.tier}: ${row.passedCases}/${row.scoredCases} passed, ${row.erroredCases} errored, fallback ${row.fallbackCount}, latency ${formatMetric(row.avgLatencyMs)} ms, cost ${row.estimatedCostUsd.toFixed(6)}, retrieval ${formatMetric(row.retrievalRecall)}, citation ${formatMetric(row.citationAccuracy)}, key points ${formatMetric(row.keyPointCoverage)}, refusal ${formatMetric(row.refusalAccuracy)}`,
      );
    }
  }

  const failed = run.results.filter((result) => result.outcome === 'FAILED');
  const errored = run.results.filter((result) => result.outcome === 'ERRORED');
  if (failed.length > 0) {
    console.log('failed cases:');
    for (const result of failed) {
      console.log(`  - ${result.caseName}: ${result.judgeReasoning ?? 'quality check failed'}`);
    }
  }
  if (errored.length > 0) {
    console.log('errored cases (excluded from quality scores):');
    for (const result of errored) {
      console.log(`  - ${result.caseName}: ${result.errorKind ?? 'INFRA'} ${result.error ?? ''}`);
    }
  }
}

function printComparison(
  runs: Array<Awaited<ReturnType<typeof executeEvalRun>>>,
): void {
  console.log('route comparison:');
  for (const run of runs) {
    console.log(
      `  ${run.routeMode}: pass ${formatRatio(run.passedCases, run.scoredCases)}, latency ${formatMetric(run.avgLatencyMs)} ms, cost ${run.estimatedCostUsd.toFixed(6)}, fallback ${formatMetric(run.fallbackRate)}`,
    );
  }
}

function formatMetric(value: number | null): string {
  return value === null ? 'n/a' : value.toFixed(3);
}

function formatRatio(passed: number, scored: number): string {
  if (scored <= 0) {
    return 'n/a';
  }
  return `${passed}/${scored} (${((passed / scored) * 100).toFixed(1)}%)`;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
