import type { CreateKbDocumentRequest, KbDocument } from '@resolveai/shared';
import type { PrismaClient } from '../generated/prisma/client.js';
import { AppError } from './errors.js';
import { chunkText } from './rag/chunk.js';
import { toVectorLiteral } from './rag/similarity.js';
import { withTimeout } from './rag/timeout.js';
import type { AiRuntime } from './rag/types.js';
import { serializeKbDocument } from './serialize.js';

export async function createKbDocument(
  db: PrismaClient,
  ai: AiRuntime,
  input: CreateKbDocumentRequest,
): Promise<KbDocument> {
  const chunks = chunkText(input.content);
  if (chunks.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Document content produced no chunks');
  }

  const embeddings = await withTimeout(ai.timeoutMs, (signal) =>
    ai.embeddings.embed(
      chunks.map((chunk) => chunk.content),
      signal,
    ),
  );

  const document = await db.kbDocument.create({
    data: {
      title: input.title,
      content: input.content,
      source: input.source ?? input.sourceType ?? 'MANUAL',
    },
  });

  try {
    for (const [index, chunk] of chunks.entries()) {
      const created = await db.kbChunk.create({
        data: {
          documentId: document.id,
          content: chunk.content,
          chunkIndex: chunk.index,
        },
      });
      const embedding = embeddings[index];
      if (!embedding) {
        throw new AppError(
          502,
          'AI_INVALID_RESPONSE',
          'Embedding provider returned a missing chunk vector',
        );
      }
      await persistChunkEmbedding(db, created.id, embedding);
    }
  } catch (error) {
    await db.kbDocument.delete({ where: { id: document.id } });
    throw error;
  }

  return serializeKbDocument(document, chunks.length);
}

export async function listKbDocuments(db: PrismaClient): Promise<KbDocument[]> {
  const documents = await db.kbDocument.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const chunks = await db.kbChunk.findMany();
  const counts = new Map<string, number>();
  for (const chunk of chunks) {
    counts.set(chunk.documentId, (counts.get(chunk.documentId) ?? 0) + 1);
  }

  return documents.map((document) =>
    serializeKbDocument(document, counts.get(document.id) ?? 0),
  );
}

export async function deleteKbDocument(
  db: PrismaClient,
  documentId: string | undefined,
): Promise<void> {
  if (!documentId) {
    throw new AppError(404, 'NOT_FOUND', 'Knowledge base document not found');
  }

  const existing = await db.kbDocument.findUnique({ where: { id: documentId } });
  if (!existing) {
    throw new AppError(404, 'NOT_FOUND', 'Knowledge base document not found');
  }

  await db.kbDocument.delete({ where: { id: documentId } });
}

export async function persistChunkEmbedding(
  db: PrismaClient,
  chunkId: string,
  embedding: number[],
): Promise<void> {
  const vectorLiteral = toVectorLiteral(embedding);
  await db.$executeRaw`
    UPDATE "KbChunk"
    SET embedding = ${vectorLiteral}::vector
    WHERE id = ${chunkId}
  `;
}
