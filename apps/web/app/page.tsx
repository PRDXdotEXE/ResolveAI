'use client';

import Link from 'next/link';
import {
  BadgeCheck,
  BookOpen,
  MessagesSquare,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { HealthBadge, HealthCard } from '@/components/HealthCard';
import { Logo } from '@/components/Logo';
import { ResolveStage } from '@/components/stageshow/ResolveStage';
import { useAuth } from '@/components/AuthProvider';

const features = [
  {
    icon: MessagesSquare,
    title: 'Customer Chat',
    body: 'Customers write in a live thread. Replies, typing, and read receipts stay in sync after a reconnect.',
  },
  {
    icon: ShieldCheck,
    title: 'Human approval',
    body: 'Every AI draft waits for approve, edit, or reject. ResolveAI cannot send a customer reply by itself.',
  },
  {
    icon: BookOpen,
    title: 'Knowledge Base',
    body: 'Upload the policies you actually use. Drafts cite those documents or say when the knowledge is not enough.',
  },
  {
    icon: Sparkles,
    title: 'Evaluations',
    body: 'Score golden questions for groundedness, citations, refusals, latency, and cost before a prompt change ships.',
  },
];

const steps = [
  {
    step: '01',
    title: 'Customer asks',
    body: 'A message lands in the shared inbox with its subject, status, and history.',
  },
  {
    step: '02',
    title: 'Retrieve',
    body: 'ResolveAI searches your knowledge base and keeps the passages it can actually cite.',
  },
  {
    step: '03',
    title: 'AI drafts',
    body: 'A suggested reply appears with confidence, grounding, and the sources behind it.',
  },
  {
    step: '04',
    title: 'A person decides',
    body: 'An agent approves, edits, or rejects. A new customer message makes a pending draft stale.',
  },
];

export default function HomePage() {
  const { user } = useAuth();

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#0B0F1A]/70 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-5">
          <Link href="/" aria-label="ResolveAI home">
            <Logo tone="marketing" />
          </Link>
          <nav
            className="ml-6 hidden items-center gap-5 text-sm text-[var(--marketing-muted)] md:flex"
            aria-label="Marketing"
          >
            <a href="#product" className="hover:text-white">
              Product
            </a>
            <a href="#how-it-works" className="hover:text-white">
              How it works
            </a>
            <a href="#trust" className="hover:text-white">
              Trust
            </a>
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <HealthBadge tone="marketing" />
            {user ? (
              <Link
                href={user.role === 'CUSTOMER' ? '/chat' : '/inbox'}
                className="inline-flex h-10 items-center rounded-md bg-[var(--primary)] px-3 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]"
              >
                Open workspace
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-10 items-center rounded-md px-3 text-sm font-semibold text-white hover:bg-white/10"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 overflow-x-hidden px-5 py-16 lg:grid-cols-[minmax(0,0.86fr)_minmax(0,1.24fr)] lg:gap-12 lg:py-24">
          <div>
            <p className="text-sm font-medium tracking-[0.18em] text-[var(--ai-accent)] uppercase">
              ResolveAI
            </p>
            <h1 className="mt-4 max-w-xl text-5xl leading-[1.05] font-semibold tracking-tight sm:text-6xl lg:text-[56px]">
              Smarter Support. Always in <span className="gradient-text">Control</span>.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-[var(--marketing-muted)] sm:text-lg">
              ResolveAI helps support teams answer from their own documents. The model
              drafts. A human decides. Nothing reaches the customer until someone
              approves, edits, or rejects it.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/chat"
                className="inline-flex h-11 items-center rounded-md bg-[var(--primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]"
              >
                Open Customer Chat
              </Link>
              <Link
                href="/inbox"
                className="inline-flex h-11 items-center rounded-md border border-[var(--marketing-border)] bg-white/5 px-4 text-sm font-semibold text-white hover:bg-white/10"
              >
                Open Agent Inbox
              </Link>
              <Link
                href="/evals"
                className="inline-flex h-11 items-center rounded-md border border-[var(--marketing-border)] bg-white/5 px-4 text-sm font-semibold text-white hover:bg-white/10"
              >
                Open Evals
              </Link>
              {!user ? (
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center px-2 text-sm font-semibold text-[var(--ai-accent)]"
                >
                  Sign in
                </Link>
              ) : null}
            </div>
          </div>
          <ResolveStage />
        </section>

        <section id="product" className="mx-auto max-w-6xl px-5 pb-20">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              A workspace built for review, not autopilot.
            </h2>
            <p className="mt-3 text-base leading-7 text-[var(--marketing-muted)]">
              The landing page is midnight. The product you work in is a bright, calm
              inbox. The contrast is intentional.
            </p>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {features.map((feature) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.title}
                  className="rounded-2xl border border-[var(--marketing-border)] bg-[var(--marketing-surface)] p-5"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-lg bg-[var(--marketing-elevated)] text-[var(--ai-accent)]">
                    <Icon className="h-5 w-5" strokeWidth={2} aria-hidden />
                  </span>
                  <h3 className="mt-4 text-base font-semibold">{feature.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[var(--marketing-muted)]">
                    {feature.body}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        <section
          id="how-it-works"
          className="border-y border-[var(--marketing-border)] bg-black/20"
        >
          <div className="mx-auto max-w-6xl px-5 py-16">
            <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
              How it works
            </h2>
            <ol className="mt-8 grid gap-4 md:grid-cols-4">
              {steps.map((item) => (
                <li
                  key={item.step}
                  className="rounded-2xl border border-[var(--marketing-border)] bg-[var(--marketing-surface)] p-5"
                >
                  <p className="font-mono text-xs text-[var(--cyan)]">{item.step}</p>
                  <h3 className="mt-3 text-base font-semibold">{item.title}</h3>
                  <p className="mt-2 text-sm leading-6 text-[var(--marketing-muted)]">
                    {item.body}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="trust" className="mx-auto max-w-6xl px-5 py-16">
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start">
            <div>
              <p className="inline-flex items-center gap-2 text-sm font-medium text-[var(--ai-accent)]">
                <BadgeCheck className="h-4 w-4" strokeWidth={2} aria-hidden />
                Human control
              </p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
                AI that assists. Never takes over.
              </h2>
              <ul className="mt-5 space-y-3 text-sm leading-6 text-[var(--marketing-muted)]">
                <li>
                  Drafts stay pending until an agent approves, edits, or rejects them.
                </li>
                <li>Citations have to come from retrieved knowledge-base chunks.</li>
                <li>
                  A new customer message marks an unsent draft stale so it cannot ship.
                </li>
              </ul>
            </div>
            <HealthCard tone="marketing" />
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 pb-20">
          <div className="rounded-2xl border border-[var(--marketing-border)] bg-[var(--marketing-elevated)] px-6 py-10 sm:px-10">
            <h2 className="max-w-xl text-3xl font-semibold tracking-tight sm:text-4xl">
              Open the inbox. Keep the last word.
            </h2>
            <p className="mt-3 max-w-xl text-sm leading-6 text-[var(--marketing-muted)]">
              Try the seeded customer and agent accounts, or register your own. The demo
              does not invent a second product behind the marketing page.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/login"
                className="inline-flex h-11 items-center rounded-md bg-[var(--primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="inline-flex h-11 items-center rounded-md border border-[var(--marketing-border)] px-4 text-sm font-semibold text-white"
              >
                Create an account
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[var(--marketing-border)]">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-5 py-8 sm:flex-row sm:items-center sm:justify-between">
          <Logo tone="marketing" />
          <p className="text-sm text-[var(--marketing-muted)]">
            Smarter Support. Always in Control.
          </p>
          <nav
            className="flex gap-4 text-sm text-[var(--marketing-muted)]"
            aria-label="Footer"
          >
            <Link href="/chat" className="hover:text-white">
              Chat
            </Link>
            <Link href="/inbox" className="hover:text-white">
              Inbox
            </Link>
            <Link href="/evals" className="hover:text-white">
              Evals
            </Link>
          </nav>
        </div>
      </footer>
    </>
  );
}
