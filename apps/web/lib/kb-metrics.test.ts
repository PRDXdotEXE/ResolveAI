import { describe, expect, it } from 'vitest';
import type { KbDocument } from '@resolveai/shared';
import { documentKind, kbMetrics } from './kb-metrics';

const documents: KbDocument[] = [
  {
    id: 'd1',
    title: 'Refund Policy',
    source: null,
    sourceType: 'SEED',
    content: '30 days',
    chunkCount: 2,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-02T00:00:00.000Z',
  },
  {
    id: 'd2',
    title: 'notes.md',
    source: null,
    sourceType: 'UPLOAD',
    content: 'draft',
    chunkCount: 0,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-04T00:00:00.000Z',
  },
];

describe('knowledge metrics', () => {
  it('counts documents, indexed rows, chunks, and the latest update', () => {
    expect(kbMetrics(documents)).toEqual({
      totalDocuments: 2,
      indexedDocuments: 1,
      totalChunks: 2,
      lastUpdated: '2026-12-04T00:00:00.000Z',
    });
    expect(kbMetrics([])).toEqual({
      totalDocuments: 0,
      indexedDocuments: 0,
      totalChunks: 0,
      lastUpdated: null,
    });
  });

  it('labels file kind from the source type', () => {
    expect(documentKind(documents[0]!)).toBe('Sample');
    expect(documentKind(documents[1]!)).toBe('md');
  });
});
