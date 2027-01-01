import type { KbDocument } from '@resolveai/shared';

export type KbMetrics = {
  totalDocuments: number;
  indexedDocuments: number;
  totalChunks: number;
  lastUpdated: string | null;
};

export function kbMetrics(documents: KbDocument[]): KbMetrics {
  let lastUpdated: string | null = null;
  let indexedDocuments = 0;
  let totalChunks = 0;

  for (const document of documents) {
    totalChunks += document.chunkCount;
    if (document.chunkCount > 0) {
      indexedDocuments += 1;
    }
    if (!lastUpdated || document.updatedAt > lastUpdated) {
      lastUpdated = document.updatedAt;
    }
  }

  return {
    totalDocuments: documents.length,
    indexedDocuments,
    totalChunks,
    lastUpdated,
  };
}

export function documentKind(
  document: Pick<KbDocument, 'sourceType' | 'title'>,
): string {
  const source = document.sourceType?.toUpperCase();
  if (source === 'UPLOAD') {
    const extension = document.title.split('.').pop()?.toLowerCase();
    if (
      extension &&
      extension !== document.title.toLowerCase() &&
      extension.length <= 5
    ) {
      return extension;
    }
    return 'upload';
  }
  if (source === 'SEED') {
    return 'Sample';
  }
  if (source === 'URL') {
    return 'url';
  }
  return 'text';
}
