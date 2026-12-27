import Link from 'next/link';

export default function AgentInboxPage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-6 px-6 py-16">
      <Link href="/" className="text-sm text-[var(--accent)]">
        Back to ResolveAI
      </Link>
      <h1 className="text-3xl font-semibold">Agent Inbox</h1>
      <p className="text-[var(--muted)]">
        Placeholder for the agent inbox. This is where you will review threads and
        approve AI drafts.
      </p>
    </main>
  );
}
