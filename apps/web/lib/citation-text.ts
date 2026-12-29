import type { DraftCitation } from '@resolveai/shared';

const BRACKETED_ID = /\[([A-Za-z0-9_-]{8,})\]/g;

export function citationNumberByChunkId(
  citations: Array<Pick<DraftCitation, 'chunkId'>>,
): Map<string, number> {
  const numbers = new Map<string, number>();
  for (const citation of citations) {
    if (!numbers.has(citation.chunkId)) {
      numbers.set(citation.chunkId, numbers.size + 1);
    }
  }
  return numbers;
}

export function formatDraftCitationMarkers(
  text: string,
  citations: Array<Pick<DraftCitation, 'chunkId'>>,
): string {
  const numbers = citationNumberByChunkId(citations);
  return text.replace(BRACKETED_ID, (match, chunkId: string) => {
    const number = numbers.get(chunkId);
    return number ? `[${number}]` : match;
  });
}

export function stripCitationIds(
  text: string,
  citations: Array<Pick<DraftCitation, 'chunkId'>> = [],
): string {
  const knownIds = new Set(citations.map((citation) => citation.chunkId));
  const withoutIds = text.replace(BRACKETED_ID, (match, chunkId: string) => {
    if (knownIds.has(chunkId) || looksLikeChunkId(chunkId)) {
      return '';
    }
    return match;
  });
  return tidyCitationWhitespace(withoutIds);
}

export function citationChipLabel(
  citation: Pick<DraftCitation, 'chunkId' | 'documentTitle'>,
  citations: Array<Pick<DraftCitation, 'chunkId'>>,
): string {
  const number = citationNumberByChunkId(citations).get(citation.chunkId);
  const title = citation.documentTitle.trim() || 'Knowledge base source';
  return number ? `[${number}] ${title}` : title;
}

function looksLikeChunkId(value: string): boolean {
  return /^c[a-z0-9]{20,}$/i.test(value);
}

function tidyCitationWhitespace(text: string): string {
  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+([.,;:!?])/g, '$1')
    .replace(/\(\s*\)/g, '')
    .trim();
}
