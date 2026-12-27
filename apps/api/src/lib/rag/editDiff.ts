import type { EditSummary } from '@resolveai/shared';

export function summarizeEdit(original: string, edited: string): EditSummary {
  const originalWords = countWords(original);
  const editedWords = countWords(edited);
  const levenshtein = levenshteinDistance(original, edited);
  const maxLen = Math.max(original.length, edited.length, 1);

  return {
    charDelta: edited.length - original.length,
    wordDelta: editedWords - originalWords,
    changeRatio: Math.min(1, levenshtein / maxLen),
    levenshtein,
  };
}

export function levenshteinDistance(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  if (left.length === 0) {
    return right.length;
  }
  if (right.length === 0) {
    return left.length;
  }

  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  const current = new Array<number>(right.length + 1);

  for (let i = 1; i <= left.length; i += 1) {
    current[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      current[j] = Math.min(
        (previous[j] ?? 0) + 1,
        (current[j - 1] ?? 0) + 1,
        (previous[j - 1] ?? 0) + cost,
      );
    }
    for (let j = 0; j <= right.length; j += 1) {
      previous[j] = current[j] ?? 0;
    }
  }

  return previous[right.length] ?? 0;
}

function countWords(value: string): number {
  const matches = value.trim().match(/\S+/g);
  return matches?.length ?? 0;
}
