'use client';

import Link from 'next/link';
import { HealthBadge } from '@/components/HealthCard';
import { Logo } from '@/components/Logo';
import { ResolveWalkthrough } from '@/components/stageshow/ResolveWalkthrough';
import { useAuth } from '@/components/AuthProvider';

const steps = [
  {
    title: 'A customer writes in',
    body: 'The message lands in the shared inbox with its history.',
  },
  {
    title: 'ResolveAI drafts a reply',
    body: 'The draft uses your knowledge base and lists the sources it used.',
  },
  {
    title: 'A person decides',
    body: 'An agent approves, edits, or rejects. Nothing is sent until then.',
  },
];

export default function HomePage() {
  const { user } = useAuth();
  const workspaceHref = user?.role === 'CUSTOMER' ? '/chat' : '/inbox';

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--app-bg)]/95">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-4 px-5">
          <Link href="/" aria-label="ResolveAI home">
            <Logo />
          </Link>
          <nav
            className="ml-4 hidden items-center gap-5 text-sm text-[var(--text-secondary)] md:flex"
            aria-label="Site"
          >
            <a href="#how-it-works" className="hover:text-[var(--text)]">
              How it works
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <HealthBadge />
            {user ? (
              <Link
                href={workspaceHref}
                className="inline-flex h-10 items-center rounded-md bg-[var(--primary-fill)] px-3 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]"
              >
                Open workspace
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-10 items-center rounded-md px-3 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-secondary)]"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-5 py-16 sm:py-20">
          <h1 className="max-w-2xl text-4xl leading-[1.1] font-semibold tracking-tight sm:text-5xl">
            AI drafts the reply. A person sends it.
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-8 text-[var(--text-secondary)]">
            ResolveAI is a support inbox. The model suggests an answer from your
            team&apos;s documents. A person approves, edits, or rejects it before the
            customer sees anything.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href={user ? workspaceHref : '/login'}
              className="inline-flex h-11 items-center rounded-md bg-[var(--primary-fill)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]"
            >
              {user ? 'Open workspace' : 'Try the demo'}
            </Link>
            <a
              href="#how-it-works"
              className="inline-flex h-11 items-center px-2 text-sm font-semibold text-[var(--text-secondary)] hover:text-[var(--text)]"
            >
              See how it works
            </a>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-16">
          <ResolveWalkthrough />
        </section>

        <section id="how-it-works" className="border-y border-[var(--border)] bg-white">
          <div className="mx-auto max-w-5xl px-5 py-16">
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              How it works
            </h2>
            <ol className="mt-8 grid gap-8 md:grid-cols-3">
              {steps.map((item, index) => (
                <li key={item.title}>
                  <p className="text-sm font-semibold text-[var(--primary)]">
                    Step {index + 1}
                  </p>
                  <h3 className="mt-2 text-lg font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
                    {item.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="try" className="mx-auto max-w-5xl px-5 py-16">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Try the demo
          </h2>
          <p className="mt-3 max-w-xl text-base leading-7 text-[var(--text-secondary)]">
            Sign in with one click. Reviewers usually start as the agent, then switch
            to the customer view of the same conversation.
          </p>
          <div className="mt-8 grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="text-base font-semibold">Agent inbox</h3>
              <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
                Review drafts, check sources, and approve a reply. This is the main
                product loop.
              </p>
            </div>
            <div>
              <h3 className="text-base font-semibold">Customer chat</h3>
              <p className="mt-2 text-sm leading-6 text-[var(--text-secondary)]">
                Write as a customer and watch the conversation update live.
              </p>
            </div>
          </div>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href={user ? workspaceHref : '/login'}
              className="inline-flex h-11 items-center rounded-md bg-[var(--primary-fill)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]"
            >
              {user ? 'Open workspace' : 'Try the demo'}
            </Link>
            {!user ? (
              <Link
                href="/register"
                className="inline-flex h-11 items-center rounded-md border border-[var(--border)] bg-white px-4 text-sm font-semibold"
              >
                Create an account
              </Link>
            ) : null}
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--border)]">
        <div className="mx-auto flex max-w-5xl flex-col gap-3 px-5 py-8 sm:flex-row sm:items-center sm:justify-between">
          <Logo />
          <p className="text-sm text-[var(--text-secondary)]">
            A person sends every customer reply.
          </p>
        </div>
      </footer>
    </>
  );
}
