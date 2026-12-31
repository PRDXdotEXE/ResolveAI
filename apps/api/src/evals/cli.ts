import '../loadEnv.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { executeEvalRun } from '../lib/evals.js';
import { checkEvalThresholds } from '../lib/evals/thresholds.js';
import { createFakeAiRuntime } from '../lib/rag/fake.js';
import { isOfflineDemoRuntime } from '../lib/evals/replayMetrics.js';
import { createDefaultAiRuntime } from '../lib/rag/runtime.js';

type CliOptions = {
  ci: boolean;
  live: boolean;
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
    const run = await executeEvalRun(db, ai, agent, {
      promptVersion: options.ci ? 'ci-deterministic' : 'v3-learning',
    });

    printReport(run, options);

    if (options.ci) {
      const gate = checkEvalThresholds(run);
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
  return {
    ci: argv.includes('--ci'),
    live: argv.includes('--live'),
  };
}

function printReport(
  run: Awaited<ReturnType<typeof executeEvalRun>>,
  options: CliOptions,
): void {
  const runtimeLabel = isOfflineDemoRuntime({
    chatModel: run.chatModel,
    embeddingModel: run.embeddingModel,
  })
    ? 'fake-runtime'
    : 'gemini';
  console.log(`ResolveAI eval report (${runtimeLabel}${options.ci ? ', CI tier' : ''})`);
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
  console.log('per-category:');
  for (const row of run.categoryBreakdown) {
    console.log(
      `  ${row.category}: ${row.passedCases}/${row.scoredCases} passed, ${row.erroredCases} errored, retrieval ${formatMetric(row.retrievalRecall)}, citation ${formatMetric(row.citationAccuracy)}, key points ${formatMetric(row.keyPointCoverage)}, refusal ${formatMetric(row.refusalAccuracy)}`,
    );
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
