import { Zap } from 'lucide-react';

export function Logo({
  tone = 'app',
  wordmark = true,
}: {
  tone?: 'app' | 'marketing';
  wordmark?: boolean;
}) {
  const ink =
    tone === 'marketing' ? 'text-[var(--marketing-text)]' : 'text-[var(--text)]';

  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        aria-hidden
        className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--primary-fill)] text-white shadow-[var(--shadow-sm)]"
      >
        <Zap className="h-4 w-4" strokeWidth={2.25} />
      </span>
      {wordmark ? (
        <span className={`text-[15px] font-semibold tracking-tight ${ink}`}>
          Resolve
          <span
            className={
              tone === 'marketing'
                ? 'text-[var(--ai-accent)]'
                : 'text-[var(--primary-fill)]'
            }
          >
            AI
          </span>
        </span>
      ) : null}
    </span>
  );
}
