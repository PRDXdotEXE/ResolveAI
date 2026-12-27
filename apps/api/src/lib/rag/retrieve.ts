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
