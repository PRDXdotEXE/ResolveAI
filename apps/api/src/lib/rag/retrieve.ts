import type { PrismaClient } from '../../generated/prisma/client.js';
import { cosineSimilarity, parseVectorLiteral, toVectorLiteral } from './similarity.js';

export type RetrievedChunk = {
  id: string;
  documentId: string;
  documentTitle: string;
  content: string;
  chunkIndex: number;
  similarity: number;
};

type MemorySearchDb = PrismaClient & {
  searchSimilarChunks?: (
    embedding: number[],
    topK: number,
  ) => Promise<RetrievedChunk[]> | RetrievedChunk[];
};

export async function retrieveSimilarChunks(
  db: PrismaClient,
  embedding: number[],
  options: { topK: number; minSimilarity: number },
): Promise<RetrievedChunk[]> {
  const memoryDb = db as MemorySearchDb;
  const rows =
    typeof memoryDb.searchSimilarChunks === 'function'
      ? await memoryDb.searchSimilarChunks(embedding, options.topK)
      : await queryPgvector(db, embedding, options.topK);

  return rows
    .filter((row) => row.similarity >= options.minSimilarity)
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, options.topK);
}

const LEXICAL_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'can',
  'do',
  'does',
  'for',
  'how',
  'i',
  'if',
  'in',
  'is',
  'me',
  'my',
  'of',
  'on',
  'or',
  'the',
  'to',
  'what',
  'when',
  'where',
  'will',
  'with',
  'you',
  'resolveai',
]);

export function lexicalOverlap(query: string, content: string): number {
  const queryTokens = lexicalTokens(query);
  if (queryTokens.length === 0) {
    return 0;
  }
  const contentTokens = new Set(lexicalTokens(content));
  const matched = queryTokens.filter((token) => contentTokens.has(token)).length;
  return matched / queryTokens.length;
}

export async function retrieveChunksForQuery(
  db: PrismaClient,
  embedding: number[],
  query: string,
  options: { topK: number; minSimilarity: number; lexicalFallback: boolean },
): Promise<RetrievedChunk[]> {
  const vectorHits = await retrieveSimilarChunks(db, embedding, options);
  if (!options.lexicalFallback) {
    return vectorHits;
  }

  const allChunks = await loadAllChunks(db);
  const lexicalHits = allChunks
    .map((chunk) => ({
      ...chunk,
      similarity: Math.max(chunk.similarity, lexicalOverlap(query, chunk.content)),
    }))
    .filter((chunk) => lexicalOverlap(query, chunk.content) >= 0.18)
    .sort((left, right) => right.similarity - left.similarity);

  const merged = new Map<string, RetrievedChunk>();
  for (const chunk of [...lexicalHits, ...vectorHits]) {
    if (lexicalOverlap(query, chunk.content) < 0.12) {
      continue;
    }
    if (!merged.has(chunk.id)) {
      merged.set(chunk.id, chunk);
    }
  }

  return [...merged.values()]
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, options.topK);
}

async function loadAllChunks(db: PrismaClient): Promise<RetrievedChunk[]> {
  const [chunks, documents] = await Promise.all([
    db.kbChunk.findMany(),
    db.kbDocument.findMany(),
  ]);
  const titles = new Map(documents.map((document) => [document.id, document.title]));
  return chunks.map((row) => ({
    id: row.id,
    documentId: row.documentId,
    documentTitle: titles.get(row.documentId) ?? 'Knowledge base',
    content: row.content,
    chunkIndex: row.chunkIndex,
    similarity: 0,
  }));
}

function lexicalTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((token) => token.length >= 3 && !LEXICAL_STOPWORDS.has(token));
}

async function queryPgvector(
  db: PrismaClient,
  embedding: number[],
  topK: number,
): Promise<RetrievedChunk[]> {
  const vectorLiteral = toVectorLiteral(embedding);
  const rows = await db.$queryRaw<
    Array<{
      id: string;
      documentId: string;
      documentTitle: string;
      content: string;
      chunkIndex: number;
      similarity: number | string;
    }>
  >`
    SELECT
      c.id,
      c."documentId",
      c.content,
      c."chunkIndex",
      d.title AS "documentTitle",
      1 - (c.embedding <=> ${vectorLiteral}::vector) AS similarity
    FROM "KbChunk" c
    INNER JOIN "KbDocument" d ON d.id = c."documentId"
    WHERE c.embedding IS NOT NULL
    ORDER BY c.embedding <=> ${vectorLiteral}::vector ASC
    LIMIT ${topK}
  `;

  return rows.map((row) => ({
    id: row.id,
    documentId: row.documentId,
    documentTitle: row.documentTitle,
    content: row.content,
    chunkIndex: Number(row.chunkIndex),
    similarity: Number(row.similarity),
  }));
}

export function rankChunksByCosine(
  query: number[],
  chunks: Array<{
    id: string;
    documentId: string;
    documentTitle: string;
    content: string;
    chunkIndex: number;
    embedding: number[] | null;
  }>,
  topK: number,
): RetrievedChunk[] {
  return chunks
    .filter((chunk) => chunk.embedding && chunk.embedding.length > 0)
    .map((chunk) => ({
      id: chunk.id,
      documentId: chunk.documentId,
      documentTitle: chunk.documentTitle,
      content: chunk.content,
      chunkIndex: chunk.chunkIndex,
      similarity: cosineSimilarity(query, chunk.embedding ?? []),
    }))
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, topK);
}

export function embeddingFromSqlValue(value: unknown): number[] | null {
  return parseVectorLiteral(value);
}
