import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from './Logo';

export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--app-bg)] text-[var(--text)]">
      <div className="mx-auto flex min-h-screen w-full max-w-md flex-col px-5 py-6">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="ResolveAI home">
            <Logo />
          </Link>
          <Link
            href="/"
            className="text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text)]"
          >
            Back to site
          </Link>
        </div>
        <div className="flex flex-1 flex-col justify-center py-10">{children}</div>
      </div>
    </div>
  );
}
