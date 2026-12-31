import {
  DraftRouteSchema,
  type DraftRoute,
  type LearningInsights,
  type LearningRange,
  type LearningRoutingStats,
  type ReplyExampleCategory,
  type ReplyExampleOutcome,
} from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';

const TOP_LIMIT = 6;

type MemoryInsightsDb = PrismaClient & {
  __replyExamples?: Array<{
    outcome: ReplyExampleOutcome;
    category: ReplyExampleCategory;
    lesson: string | null;
    rejectReason: string | null;
    changeRatio: number;
    createdAt: Date;
  }>;
};

type OutcomeCountRow = { outcome: ReplyExampleOutcome; count: number };
type CategoryCountRow = { category: ReplyExampleCategory; count: number };
type DailyCountRow = { date: string; outcome: ReplyExampleOutcome; count: number };
type LessonCountRow = { lesson: string; count: number };
type ReasonCountRow = { reason: string; count: number };

export async function getLearningInsights(
  db: PrismaClient,
  range: LearningRange,
  now = new Date(),
): Promise<LearningInsights> {
  const start = rangeStart(range, now);
  const memory = db as MemoryInsightsDb;
  const source =
    Array.isArray(memory.__replyExamples)
      ? memoryInsights(memory.__replyExamples, start)
      : await sqlInsights(db, start);
  const routing = await loadRoutingStats(db, start);

  return {
    ...buildInsights(range, start, now, source),
    routing,
  };
}

async function loadRoutingStats(
  db: PrismaClient,
  start: Date | null,
): Promise<LearningRoutingStats> {
  const drafts = await db.aiDraft.findMany({
    where: start ? { createdAt: { gte: start } } : undefined,
    select: { latencyMs: true, generationMeta: true, createdAt: true },
  });

  let fastCount = 0;
  let strongCount = 0;
  let skippedCount = 0;
  let fallbackCount = 0;
  const latencies: number[] = [];
  const fastLatencies: number[] = [];
  const strongLatencies: number[] = [];

  for (const draft of drafts) {
    const route = readDraftRoute(draft.generationMeta);
    if (!route) {
      skippedCount += 1;
      continue;
    }
    if (route.servedTier === 'FAST') {
      fastCount += 1;
      if (typeof draft.latencyMs === 'number') {
        fastLatencies.push(draft.latencyMs);
      }
    } else {
      strongCount += 1;
      if (typeof draft.latencyMs === 'number') {
        strongLatencies.push(draft.latencyMs);
      }
    }
    if (route.fallback) {
      fallbackCount += 1;
    }
    if (typeof draft.latencyMs === 'number') {
      latencies.push(draft.latencyMs);
    }
  }

  const routed = fastCount + strongCount;
  return {
    totalDrafts: drafts.length,
    fastCount,
    strongCount,
    skippedCount,
    fallbackCount,
    fastShare: rate(fastCount, routed),
    strongShare: rate(strongCount, routed),
    fallbackRate: rate(fallbackCount, routed),
    avgLatencyMs: averageOrNull(latencies),
    avgFastLatencyMs: averageOrNull(fastLatencies),
    avgStrongLatencyMs: averageOrNull(strongLatencies),
  };
}

function readDraftRoute(generationMeta: unknown): DraftRoute | null {
  if (!generationMeta || typeof generationMeta !== 'object' || !('route' in generationMeta)) {
    return null;
  }
  const parsed = DraftRouteSchema.safeParse(generationMeta.route);
  return parsed.success ? parsed.data : null;
}

function averageOrNull(values: number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function rangeStart(range: LearningRange, now: Date): Date | null {
  if (range === 'all') {
    return null;
  }
  const days = range === '7d' ? 7 : 30;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

async function sqlInsights(db: PrismaClient, start: Date | null) {
  const startFilter = start ?? new Date(0);
  const [outcomes, categories, daily, lessons, reasons, editAvg] = await Promise.all([
    db.$queryRaw<OutcomeCountRow[]>`
      SELECT outcome, COUNT(*)::int AS count
      FROM "ReplyExample"
      WHERE "createdAt" >= ${startFilter}
      GROUP BY outcome
    `,
    db.$queryRaw<CategoryCountRow[]>`
      SELECT category, COUNT(*)::int AS count
      FROM "ReplyExample"
      WHERE "createdAt" >= ${startFilter}
        AND category <> 'NONE'
      GROUP BY category
      ORDER BY count DESC, category ASC
      LIMIT ${TOP_LIMIT}
    `,
    db.$queryRaw<DailyCountRow[]>`
      SELECT to_char(date_trunc('day', "createdAt"), 'YYYY-MM-DD') AS date,
             outcome,
             COUNT(*)::int AS count
      FROM "ReplyExample"
      WHERE "createdAt" >= ${startFilter}
      GROUP BY 1, outcome
      ORDER BY 1 ASC
    `,
    db.$queryRaw<LessonCountRow[]>`
      SELECT MIN(lesson) AS lesson, COUNT(*)::int AS count
      FROM "ReplyExample"
      WHERE "createdAt" >= ${startFilter}
        AND lesson IS NOT NULL
        AND length(trim(lesson)) > 0
      GROUP BY lower(trim(lesson))
      ORDER BY count DESC, lesson ASC
      LIMIT ${TOP_LIMIT}
    `,
    db.$queryRaw<ReasonCountRow[]>`
      SELECT "rejectReason" AS reason, COUNT(*)::int AS count
      FROM "ReplyExample"
      WHERE "createdAt" >= ${startFilter}
        AND outcome = 'REJECTED'
        AND "rejectReason" IS NOT NULL
      GROUP BY "rejectReason"
      ORDER BY count DESC, reason ASC
      LIMIT ${TOP_LIMIT}
    `,
    db.$queryRaw<Array<{ avg: number | null }>>`
      SELECT AVG("changeRatio") AS avg
      FROM "ReplyExample"
      WHERE "createdAt" >= ${startFilter}
        AND outcome = 'EDITED'
    `,
  ]);

  return {
    outcomes,
    categories,
    daily,
    lessons,
    reasons,
    avgEditChangeRatio: editAvg[0]?.avg ?? null,
  };
}

function memoryInsights(
  rows: NonNullable<MemoryInsightsDb['__replyExamples']>,
  start: Date | null,
) {
  const scoped = rows.filter((row) => !start || row.createdAt >= start);
  const outcomes = countBy(scoped, (row) => row.outcome).map(([outcome, count]) => ({
    outcome,
    count,
  }));
  const categories = countBy(
    scoped.filter((row) => row.category !== 'NONE'),
    (row) => row.category,
  )
    .map(([category, count]) => ({ category, count }))
    .sort((left, right) => right.count - left.count || left.category.localeCompare(right.category))
    .slice(0, TOP_LIMIT);
  const dailyMap = new Map<string, DailyCountRow>();
  for (const row of scoped) {
    const date = utcDate(row.createdAt);
    const key = `${date}:${row.outcome}`;
    const current = dailyMap.get(key);
    dailyMap.set(key, {
      date,
      outcome: row.outcome,
      count: (current?.count ?? 0) + 1,
    });
  }
  const lessonGroups = new Map<string, { lesson: string; count: number }>();
  for (const row of scoped) {
    const lesson = row.lesson?.trim();
    if (!lesson) {
      continue;
    }
    const key = lesson.toLowerCase();
    const current = lessonGroups.get(key);
    lessonGroups.set(key, {
      lesson: current?.lesson ?? lesson,
      count: (current?.count ?? 0) + 1,
    });
  }
  const reasons = countBy(
    scoped.filter((row) => row.outcome === 'REJECTED' && row.rejectReason),
    (row) => row.rejectReason ?? '',
  )
    .map(([reason, count]) => ({ reason, count }))
    .sort((left, right) => right.count - left.count || left.reason.localeCompare(right.reason))
    .slice(0, TOP_LIMIT);
  const edits = scoped.filter((row) => row.outcome === 'EDITED');
  const avgEditChangeRatio =
    edits.length === 0
      ? null
      : edits.reduce((sum, row) => sum + row.changeRatio, 0) / edits.length;

  return {
    outcomes,
    categories,
    daily: [...dailyMap.values()],
    lessons: [...lessonGroups.values()]
      .sort((left, right) => right.count - left.count || left.lesson.localeCompare(right.lesson))
      .slice(0, TOP_LIMIT),
    reasons,
    avgEditChangeRatio,
  };
}

function buildInsights(
  range: LearningRange,
  start: Date | null,
  now: Date,
  source: {
    outcomes: OutcomeCountRow[];
    categories: CategoryCountRow[];
    daily: DailyCountRow[];
    lessons: LessonCountRow[];
    reasons: ReasonCountRow[];
    avgEditChangeRatio: number | null;
  },
): Omit<LearningInsights, 'routing'> {
  const outcomes = {
    approved: countFor(source.outcomes, 'APPROVED'),
    edited: countFor(source.outcomes, 'EDITED'),
    rejected: countFor(source.outcomes, 'REJECTED'),
  };
  const total = outcomes.approved + outcomes.edited + outcomes.rejected;
  const categoryTotal = source.categories.reduce((sum, row) => sum + row.count, 0);

  return {
    range,
    total,
    outcomes,
    rates: {
      approval: rate(outcomes.approved, total),
      edit: rate(outcomes.edited, total),
      reject: rate(outcomes.rejected, total),
    },
    avgEditChangeRatio:
      source.avgEditChangeRatio === null
        ? null
        : Math.min(1, Math.max(0, Number(source.avgEditChangeRatio))),
    daily: fillDailyBuckets(range, start, now, source.daily),
    categories: source.categories.map((row) => ({
      category: row.category,
      count: row.count,
      share: rate(row.count, categoryTotal || total),
    })),
    lessons: source.lessons.map((row) => ({
      lesson: row.lesson,
      count: row.count,
    })),
    rejectReasons: source.reasons.map((row) => ({
      reason: row.reason,
      count: row.count,
    })),
  };
}

function fillDailyBuckets(
  range: LearningRange,
  start: Date | null,
  now: Date,
  rows: DailyCountRow[],
) {
  const byDate = new Map<string, { approved: number; edited: number; rejected: number }>();
  for (const row of rows) {
    const current = byDate.get(row.date) ?? { approved: 0, edited: 0, rejected: 0 };
    if (row.outcome === 'APPROVED') current.approved += row.count;
    if (row.outcome === 'EDITED') current.edited += row.count;
    if (row.outcome === 'REJECTED') current.rejected += row.count;
    byDate.set(row.date, current);
  }

  const dates =
    range === 'all'
      ? [...byDate.keys()].sort()
      : eachUtcDate(start ?? now, now);

  return dates.map((date) => ({
    date,
    ...(byDate.get(date) ?? { approved: 0, edited: 0, rejected: 0 }),
  }));
}

function eachUtcDate(start: Date, end: Date): string[] {
  const dates: string[] = [];
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const last = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());
  while (cursor.getTime() <= last) {
    dates.push(utcDate(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
}

function utcDate(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function countFor(rows: OutcomeCountRow[], outcome: ReplyExampleOutcome): number {
  return rows.find((row) => row.outcome === outcome)?.count ?? 0;
}

function rate(part: number, total: number): number {
  return total === 0 ? 0 : part / total;
}

function countBy<T, K extends string>(rows: T[], key: (row: T) => K): Array<[K, number]> {
  const counts = new Map<K, number>();
  for (const row of rows) {
    const value = key(row);
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()];
}
