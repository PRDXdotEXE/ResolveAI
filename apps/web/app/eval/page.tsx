import Link from 'next/link';

export default function EvalTabPage() {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-4 px-4 py-16 sm:px-6">
      <p className="text-sm font-medium tracking-[0.18em] text-[var(--accent)] uppercase">
        Evaluation
      </p>
      <h1 className="text-3xl font-semibold">Eval Tab</h1>
      <p className="text-[var(--muted)] leading-7">
        Scoring and review tools land after the inbox can produce replies. Use Customer
        Chat and the Agent Inbox to exercise the live support loop first.
      </p>
      <div className="flex gap-3">
        <Link
          href="/chat"
          className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-white"
        >
          Customer Chat
        </Link>
        <Link
          href="/inbox"
          className="rounded-xl border border-[var(--line)] bg-white px-4 py-2 text-sm font-semibold"
        >
          Agent Inbox
        </Link>
      </div>
    </main>
  );
}
