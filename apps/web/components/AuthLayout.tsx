import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './Logo';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <section className="marketing-glow relative hidden flex-col justify-between overflow-hidden px-12 py-10 text-[var(--marketing-text)] lg:flex">
        <Link href="/" aria-label="ResolveAI home">
          <Logo tone="marketing" />
        </Link>
        <div className="max-w-md">
          <p className="text-sm font-medium tracking-[0.16em] text-[var(--ai-accent)] uppercase">
            Midnight Intelligence
          </p>
          <p className="mt-4 text-4xl leading-tight font-semibold tracking-tight">
            Smarter Support.
            <span className="gradient-text"> Always in Control.</span>
          </p>
          <p className="mt-4 text-base leading-7 text-[var(--marketing-muted)]">
            AI drafts the reply from your own documents. A person approves, edits, or
            rejects it. ResolveAI never sends a customer message on its own.
          </p>
        </div>
        <p className="text-sm text-[var(--marketing-muted)]">
          Demo customer Casey Customer · Demo agent Alex Agent
        </p>
      </section>
      <section className="flex min-h-screen flex-col bg-white text-[var(--text)]">
        <div className="flex items-center justify-between px-6 py-5 lg:px-12">
          <Link href="/" className="lg:hidden" aria-label="ResolveAI home">
            <Logo />
          </Link>
          <Link
            href="/"
            className="ml-auto text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text)]"
          >
            Back to site
          </Link>
        </div>
        <div className="flex flex-1 items-center justify-center px-6 pb-12 lg:px-12">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </section>
    </div>
  );
}
