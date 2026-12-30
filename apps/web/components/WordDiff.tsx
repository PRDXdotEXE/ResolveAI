import { diffWords } from '@/lib/word-diff';

export function WordDiff({
  before,
  after,
}: {
  before: string;
  after: string | null;
}) {
  if (after === null) {
    return (
      <p className="text-sm leading-6 text-[var(--text-secondary)]">
        No reply was sent. The original draft is shown above.
      </p>
    );
  }

  const tokens = diffWords(before, after);
  if (tokens.length === 0) {
    return (
      <p className="text-sm leading-6 text-[var(--text-secondary)]">
        Both texts are empty.
      </p>
    );
  }

  return (
    <p className="text-sm leading-7 text-[var(--text)]">
      {tokens.map((token, index) => {
        if (token.kind === 'added') {
          return (
            <ins
              key={`${token.kind}-${index}`}
              className="rounded-sm bg-[#DCFCE7] px-0.5 text-[#14532D] no-underline"
            >
              {token.text}{' '}
            </ins>
          );
        }
        if (token.kind === 'removed') {
          return (
            <del
              key={`${token.kind}-${index}`}
              className="rounded-sm bg-[#FEE2E2] px-0.5 text-[#7F1D1D]"
            >
              {token.text}{' '}
            </del>
          );
        }
        return <span key={`${token.kind}-${index}`}>{token.text} </span>;
      })}
    </p>
  );
}
