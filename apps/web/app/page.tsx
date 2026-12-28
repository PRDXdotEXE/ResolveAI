'use client';

import Link from 'next/link';
import { HealthCard } from '@/components/HealthCard';
import { useAuth } from '@/components/AuthProvider';

export default function HomePage() {
  const { user } = useAuth();

  return (
    <main className="mx-auto flex max-w-5xl flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="space-y-3">
        <p className="text-sm font-medium tracking-[0.18em] text-[var(--accent)] uppercase">
          ResolveAI
        </p>
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight">
          Real-time support with human-approved AI replies
        </h1>
        <p className="max-w-2xl text-base leading-7 text-[var(--muted)]">
          Customers chat live, agents work a shared inbox, and every AI draft stays
          grounded in the knowledge base until a person approves, edits, or rejects it.
        </p>
      </header>

      <div className="flex flex-wrap gap-3">
        <Link
          href="/chat"
          className="rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-white"
        >
          Open Customer Chat
        </Link>
        <Link
          href="/inbox"
          className="rounded-xl border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold"
        >
          Open Agent Inbox
        </Link>
        <Link
          href="/evals"
          className="rounded-xl border border-[var(--line)] bg-white px-4 py-2.5 text-sm font-semibold"
        >
          Open Evals
        </Link>
        {!user ? (
          <Link
            href="/login"
            className="rounded-xl px-4 py-2.5 text-sm font-semibold text-[var(--accent-strong)]"
          >
            Sign in
          </Link>
        ) : null}
      </div>

      <HealthCard />

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <FeatureCard
          title="Customer Chat"
          body="Start a conversation, watch replies arrive live, and keep the thread in sync after a reconnect."
        />
        <FeatureCard
          title="HITL Agent Inbox"
          body="Filter the queue, reply manually, generate a cited draft, then approve, edit, or reject it."
        />
        <FeatureCard
          title="Knowledge Base"
          body="Add policy documents that drafts can cite, and remove outdated sources without leaving the inbox."
        />
        <FeatureCard
          title="Evals"
          body="Run golden support questions through retrieval and Gemini, then compare groundedness, citations, refusals, and cost."
        />
      </section>
    </main>
  );
}

function FeatureCard({ title, body }: { title: string; body: string }) {
  return (
    <article className="rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-5 shadow-sm">
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{body}</p>
    </article>
  );
}
