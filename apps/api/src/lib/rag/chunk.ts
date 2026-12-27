export type ChunkOptions = {
  chunkSize?: number;
  overlap?: number;
};

export type TextChunk = {
  index: number;
  content: string;
};

const DEFAULT_CHUNK_SIZE = 500;
const DEFAULT_OVERLAP = 90;

export function chunkText(text: string, options: ChunkOptions = {}): TextChunk[] {
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  const overlap = options.overlap ?? DEFAULT_OVERLAP;

  if (chunkSize < 1) {
    throw new Error('chunkSize must be at least 1');
  }
  if (overlap < 0 || overlap >= chunkSize) {
    throw new Error('overlap must be >= 0 and smaller than chunkSize');
  }

  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return [];
  }

  const units = splitIntoUnits(normalized);
  const chunks: string[] = [];
  let current = '';

  for (const unit of units) {
    if (unit.length > chunkSize) {
      if (current) {
        chunks.push(current);
        current = '';
      }
      chunks.push(...splitLongUnit(unit, chunkSize, overlap));
      continue;
    }

    const candidate = current ? `${current}${separatorFor(current, unit)}${unit}` : unit;
    if (candidate.length <= chunkSize) {
      current = candidate;
      continue;
    }

    if (current) {
      chunks.push(current);
      current = overlapPrefix(current, overlap);
      const overlapped = current
        ? `${current}${separatorFor(current, unit)}${unit}`
        : unit;
      current = overlapped.length <= chunkSize ? overlapped : unit;
    } else {
      current = unit;
    }
  }

  if (current) {
    chunks.push(current);
  }

  return chunks.map((content, index) => ({ index, content }));
}

function splitIntoUnits(text: string): string[] {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  const units: string[] = [];
  for (const paragraph of paragraphs) {
    const sentences = paragraph
      .split(/(?<=[.!?])\s+/)
      .map((sentence) => sentence.trim())
      .filter(Boolean);
    if (sentences.length === 0) {
      units.push(paragraph);
      continue;
    }
    units.push(...sentences);
  }
  return units;
}

function splitLongUnit(unit: string, chunkSize: number, overlap: number): string[] {
  const parts: string[] = [];
  let start = 0;
  while (start < unit.length) {
    const end = Math.min(unit.length, start + chunkSize);
    parts.push(unit.slice(start, end).trim());
    if (end >= unit.length) {
      break;
    }
    start = Math.max(end - overlap, start + 1);
  }
  return parts.filter(Boolean);
}

function overlapPrefix(previous: string, overlap: number): string {
  if (overlap === 0 || previous.length === 0) {
    return '';
  }

  const slice = previous.slice(Math.max(0, previous.length - overlap)).trim();
  if (!slice) {
    return '';
  }

  const space = slice.indexOf(' ');
  if (space > 0 && space < slice.length - 1) {
    return slice.slice(space + 1).trim();
  }

  return slice;
}

function separatorFor(current: string, next: string): string {
  if (!current) {
    return '';
  }
  if (current.endsWith('\n') || next.startsWith('\n')) {
    return '';
  }
  return ' ';
}
