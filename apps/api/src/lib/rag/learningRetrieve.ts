import type { PrismaClient } from '../../generated/prisma/client.js';
import { cosineSimilarity, toVectorLiteral } from './similarity.js';

export type RetrievedExample = {
  id: string;
  conversationId: string;
  customerMessage: string;
  sentReply: string;
  outcome: 'APPROVED' | 'EDITED';
  similarity: number;
};

export type FrequentLesson = {
  lesson: string;
  count: number;
};

type MemoryExampleDb = PrismaClient & {
  __replyExamples?: Array<{
    id: string;
    conversationId: string;
    customerMessage: string;
    sentReply: string | null;
    outcome: 'APPROVED' | 'EDITED' | 'REJECTED';
    lesson: string | null;
    active: boolean;
    questionEmbedding: number[] | null;
  }>;
  searchSimilarExamples?: (
    embedding: number[],
    options: {
      topK: number;
      conversationId?: string;
      excludeExampleIds?: string[];
    },
  ) => RetrievedExample[];
};

const LESSON_CACHE_MS = 30_000;
let lessonCache: { expiresAt: number; lessons: FrequentLesson[] } | null = null;

export function readLearningEnabled(): boolean {
  const raw = process.env.LEARNING_ENABLED?.trim().toLowerCase();
  if (!raw) {
    return true;
  }
  return raw !== '0' && raw !== 'false' && raw !== 'off';
}

export function readLearningTopK(): number {
  return readPositiveInt(process.env.LEARNING_TOP_K, 3);
}

export function readLearningLessonLimit(): number {
  return readPositiveInt(process.env.LEARNING_LESSON_LIMIT, 3);
}

export function readLearningMinSimilarity(): number {
  const parsed = Number(process.env.LEARNING_MIN_SIMILARITY ?? 0.5);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0.5;
}

export async function retrieveSimilarExamples(
  db: PrismaClient,
  embedding: number[],
  options: {
    topK: number;
    minSimilarity: number;
    conversationId?: string;
    excludeExampleIds?: string[];
  },
): Promise<RetrievedExample[]> {
  const memory = db as MemoryExampleDb;
  const rows =
    typeof memory.searchSimilarExamples === 'function'
      ? memory.searchSimilarExamples(embedding, options)
      : Array.isArray(memory.__replyExamples)
        ? rankMemoryExamples(memory.__replyExamples, embedding, options)
        : await queryPgvectorExamples(db, embedding, options);

  const excluded = new Set(options.excludeExampleIds ?? []);
  return rows
    .filter(
      (row) =>
        row.similarity >= options.minSimilarity &&
        !excluded.has(row.id) &&
        row.conversationId !== options.conversationId,
    )
    .slice(0, options.topK);
}

export async function loadFrequentLessons(
  db: PrismaClient,
  limit: number,
  options: { excludeConversationId?: string } = {},
): Promise<FrequentLesson[]> {
  const now = Date.now();
  const useCache = !options.excludeConversationId;
  if (useCache && lessonCache && lessonCache.expiresAt > now) {
    return lessonCache.lessons.slice(0, limit);
  }

  const memory = db as MemoryExampleDb;
  const lessons = Array.isArray(memory.__replyExamples)
    ? rankMemoryLessons(memory.__replyExamples, limit, options.excludeConversationId)
    : await queryFrequentLessons(db, limit, options.excludeConversationId);

  if (useCache) {
    lessonCache = { expiresAt: now + LESSON_CACHE_MS, lessons };
  }
  return lessons.slice(0, limit);
}

export function clearLessonCache(): void {
  lessonCache = null;
}

async function queryPgvectorExamples(
  db: PrismaClient,
  embedding: number[],
  options: {
    topK: number;
    conversationId?: string;
    excludeExampleIds?: string[];
  },
): Promise<RetrievedExample[]> {
  const vectorLiteral = toVectorLiteral(embedding);
  const conversationId = options.conversationId ?? '';
  const fetchLimit = options.topK + (options.excludeExampleIds?.length ?? 0);
  const rows = await db.$queryRaw<
    Array<{
      id: string;
      conversationId: string;
      customerMessage: string;
      sentReply: string;
      outcome: 'APPROVED' | 'EDITED';
      similarity: number | string;
    }>
  >`
    SELECT
      id,
      "conversationId",
      "customerMessage",
      "sentReply",
      outcome,
      1 - ("questionEmbedding" <=> ${vectorLiteral}::vector) AS similarity
    FROM "ReplyExample"
    WHERE active = true
      AND "questionEmbedding" IS NOT NULL
      AND "sentReply" IS NOT NULL
      AND outcome IN ('APPROVED', 'EDITED')
      AND "conversationId" <> ${conversationId}
    ORDER BY "questionEmbedding" <=> ${vectorLiteral}::vector ASC
    LIMIT ${fetchLimit}
  `;

  return rows.map((row) => ({
    id: row.id,
    conversationId: row.conversationId,
    customerMessage: row.customerMessage,
    sentReply: row.sentReply,
    outcome: row.outcome,
    similarity: Number(row.similarity),
  }));
}

async function queryFrequentLessons(
  db: PrismaClient,
  limit: number,
  excludeConversationId?: string,
): Promise<FrequentLesson[]> {
  if (excludeConversationId) {
    return db.$queryRaw<FrequentLesson[]>`
      SELECT MIN(lesson) AS lesson, COUNT(*)::int AS count
      FROM "ReplyExample"
      WHERE active = true
        AND lesson IS NOT NULL
        AND length(trim(lesson)) > 0
        AND "conversationId" <> ${excludeConversationId}
      GROUP BY lower(trim(lesson))
      ORDER BY count DESC, lesson ASC
      LIMIT ${limit}
    `;
  }

  return db.$queryRaw<FrequentLesson[]>`
    SELECT MIN(lesson) AS lesson, COUNT(*)::int AS count
    FROM "ReplyExample"
    WHERE active = true
      AND lesson IS NOT NULL
      AND length(trim(lesson)) > 0
    GROUP BY lower(trim(lesson))
    ORDER BY count DESC, lesson ASC
    LIMIT ${limit}
  `;
}

function rankMemoryExamples(
  rows: NonNullable<MemoryExampleDb['__replyExamples']>,
  embedding: number[],
  options: {
    topK: number;
    conversationId?: string;
    excludeExampleIds?: string[];
  },
): RetrievedExample[] {
  const excluded = new Set(options.excludeExampleIds ?? []);
  return rows
    .filter(
      (row) =>
        row.active &&
        row.sentReply &&
        (row.outcome === 'APPROVED' || row.outcome === 'EDITED') &&
        row.questionEmbedding &&
        row.conversationId !== options.conversationId &&
        !excluded.has(row.id),
    )
    .map((row) => ({
      id: row.id,
      conversationId: row.conversationId,
      customerMessage: row.customerMessage,
      sentReply: row.sentReply ?? '',
      outcome: row.outcome as 'APPROVED' | 'EDITED',
      similarity: cosineSimilarity(embedding, row.questionEmbedding ?? []),
    }))
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, options.topK);
}

function rankMemoryLessons(
  rows: NonNullable<MemoryExampleDb['__replyExamples']>,
  limit: number,
  excludeConversationId?: string,
): FrequentLesson[] {
  const groups = new Map<string, FrequentLesson>();
  for (const row of rows) {
    if (!row.active || !row.lesson?.trim()) {
      continue;
    }
    if (excludeConversationId && row.conversationId === excludeConversationId) {
      continue;
    }
    const key = row.lesson.trim().toLowerCase();
    const current = groups.get(key);
    groups.set(key, {
      lesson: current?.lesson ?? row.lesson.trim(),
      count: (current?.count ?? 0) + 1,
    });
  }
  return [...groups.values()]
    .sort((left, right) => right.count - left.count || left.lesson.localeCompare(right.lesson))
    .slice(0, limit);
}

function readPositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value ?? fallback);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}
