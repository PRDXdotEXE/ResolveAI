export type DiffToken = {
  kind: 'same' | 'added' | 'removed';
  text: string;
};

export function diffWords(before: string, after: string): DiffToken[] {
  const left = tokenize(before);
  const right = tokenize(after);
  const lengths = lcsTable(left, right);
  const tokens: DiffToken[] = [];
  let i = left.length;
  let j = right.length;

  while (i > 0 && j > 0) {
    if (left[i - 1] === right[j - 1]) {
      tokens.push({ kind: 'same', text: left[i - 1] ?? '' });
      i -= 1;
      j -= 1;
    } else if ((lengths[i]?.[j - 1] ?? 0) > (lengths[i - 1]?.[j] ?? 0)) {
      tokens.push({ kind: 'added', text: right[j - 1] ?? '' });
      j -= 1;
    } else {
      tokens.push({ kind: 'removed', text: left[i - 1] ?? '' });
      i -= 1;
    }
  }
  while (i > 0) {
    tokens.push({ kind: 'removed', text: left[i - 1] ?? '' });
    i -= 1;
  }
  while (j > 0) {
    tokens.push({ kind: 'added', text: right[j - 1] ?? '' });
    j -= 1;
  }

  return mergeTokens(tokens.reverse());
}

function tokenize(value: string): string[] {
  return value.trim().length === 0 ? [] : value.trim().split(/\s+/);
}

function lcsTable(left: string[], right: string[]): number[][] {
  const table = Array.from({ length: left.length + 1 }, () =>
    new Array<number>(right.length + 1).fill(0),
  );
  for (let i = 1; i <= left.length; i += 1) {
    for (let j = 1; j <= right.length; j += 1) {
      table[i]![j] =
        left[i - 1] === right[j - 1]
          ? (table[i - 1]?.[j - 1] ?? 0) + 1
          : Math.max(table[i - 1]?.[j] ?? 0, table[i]?.[j - 1] ?? 0);
    }
  }
  return table;
}

function mergeTokens(tokens: DiffToken[]): DiffToken[] {
  const merged: DiffToken[] = [];
  for (const token of tokens) {
    const last = merged[merged.length - 1];
    if (last && last.kind === token.kind) {
      last.text = `${last.text} ${token.text}`;
    } else {
      merged.push({ ...token });
    }
  }
  return merged;
}
