import Link from 'next/link';

export default function EvalTabPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-16">
      <Link href="/" className="text-sm text-[var(--accent)]">
        Back to ResolveAI
      </Link>
      <h1 className="text-3xl font-semibold">Eval Tab</h1>
      <p className="text-[var(--muted)]">
        Placeholder for evaluation. You will add scoring and review tools after the
        inbox can produce replies.
      </p>
    </main>
  );
}
