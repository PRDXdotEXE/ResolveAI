'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { HealthBadge } from './HealthCard';
import { RoleBadge } from './StatusBadge';
import { useAuth } from './AuthProvider';

const links = [
  { href: '/', label: 'Home' },
  { href: '/chat', label: 'Chat' },
  { href: '/inbox', label: 'Inbox' },
  { href: '/evals', label: 'Evals' },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, loading, logout } = useAuth();

  return (
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-[var(--line)] bg-[color:var(--panel)]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2 font-semibold tracking-tight"
          >
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-[var(--accent)] text-sm text-white">
              R
            </span>
            ResolveAI
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {links.map((link) => {
              const active =
                link.href === '/'
                  ? pathname === '/'
                  : pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-strong)]'
                      : 'text-[var(--muted)] hover:bg-white hover:text-[var(--foreground)]'
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <HealthBadge />
            {loading ? (
              <span className="text-xs text-[var(--muted)]">Checking session…</span>
            ) : user ? (
              <>
                <div className="hidden items-center gap-2 sm:flex">
                  <span className="max-w-[10rem] truncate text-sm font-medium">
                    {user.name}
                  </span>
                  <RoleBadge role={user.role} />
                </div>
                <button
                  type="button"
                  onClick={logout}
                  className="rounded-lg border border-[var(--line)] bg-white px-3 py-1.5 text-sm font-medium hover:border-[var(--accent)]"
                >
                  Sign out
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-white"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
        <nav
          className="flex gap-1 overflow-x-auto border-t border-[var(--line)] px-4 py-2 md:hidden"
          aria-label="Primary mobile"
        >
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--muted)]"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </header>
      <div className="flex-1">{children}</div>
    </div>
  );
}
