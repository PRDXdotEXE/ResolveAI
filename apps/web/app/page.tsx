import Link from 'next/link';
import type { HealthResponse } from '@resolveai/shared';

const starterHealth: HealthResponse = {
  status: 'ok',
  db: 'not_checked',
  pgvector: false,
};

const tabs = [
  {
    href: '/chat',
    title: 'Customer Chat',
    description:
      'The customer-facing conversation view. You will add live messages here.',
  },
  {
    href: '/inbox',
    title: 'Agent Inbox',
    description:
      'The agent workspace for reviewing threads and approving or editing AI drafts.',
  },
  {
    href: '/eval',
    title: 'Eval Tab',
    description:
      'The evaluation surface for scoring reply quality once the inbox works.',
  },
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col gap-10 px-6 py-16">
      <header className="space-y-3">
        <p className="text-sm font-medium tracking-[0.18em] text-[var(--accent)] uppercase">
          ResolveAI
        </p>
        <h1 className="text-4xl font-semibold tracking-tight">
          Support inbox with human-approved AI replies
        </h1>
        <p className="max-w-2xl text-base leading-7 text-[var(--muted)]">
          Step 1 is the monorepo scaffold. Use the tabs below as placeholders while you
          implement chat, the agent inbox, and evaluation.
        </p>
      </header>

      <nav aria-label="ResolveAI workspaces" className="grid gap-4 md:grid-cols-3">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[var(--accent)]"
          >
            <h2 className="text-lg font-semibold">{tab.title}</h2>
            <p className="mt-2 text-sm leading-6 text-[var(--muted)]">
              {tab.description}
            </p>
          </Link>
        ))}
      </nav>

      <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-5 text-sm text-[var(--muted)]">
        Shared schema wiring check:{' '}
        <code className="text-[var(--foreground)]">
          {starterHealth.status} / db={starterHealth.db} / pgvector=
          {String(starterHealth.pgvector)}
        </code>
      </section>
    </main>
  );
}
