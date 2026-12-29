export type CitationRef = {
  chunkId: string;
};

const BRACKETED_ID = /\[([A-Za-z0-9_-]{8,})\]/g;

export function stripCitationIds(
  text: string,
  citations: CitationRef[] = [],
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
