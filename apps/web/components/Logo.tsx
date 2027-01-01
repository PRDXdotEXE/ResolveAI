export function Logo({
  wordmark = true,
}: {
  tone?: 'app' | 'marketing';
  wordmark?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        aria-hidden
        className="grid h-8 w-8 place-items-center rounded-md bg-[var(--text)] text-sm font-semibold text-white"
      >
        R
      </span>
      {wordmark ? (
        <span className="text-sm font-semibold tracking-tight text-[var(--text)]">
          ResolveAI
        </span>
      ) : null}
    </span>
  );
}
