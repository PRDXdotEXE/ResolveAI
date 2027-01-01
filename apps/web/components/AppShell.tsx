'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Menu } from 'lucide-react';
import { Suspense, useEffect, useState, type ReactNode } from 'react';
import { isAgentRole } from '@/lib/thread-state';
import { AppSidebar } from './AppSidebar';
import { useAuth } from './AuthProvider';
import { DemoRoleSwitch } from './DemoRoleSwitch';
import { Logo } from './Logo';
import { RoleBadge } from './StatusBadge';

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, loading, logout, switchingDemo, switchFromRole } = useAuth();
  const [navPath, setNavPath] = useState<string | null>(null);
  const navOpen = navPath === pathname;

  useEffect(() => {
    const themeColor = '#F6F5F2';
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', themeColor);
  }, [pathname]);

  if (pathname === '/login' || pathname === '/register') {
    return <>{children}</>;
  }

  if (pathname === '/') {
    return (
      <div data-surface="landing" className="min-h-screen bg-[var(--app-bg)] text-[var(--text)]">
        {children}
      </div>
    );
  }

  const displayRole = switchingDemo ? (switchFromRole ?? user?.role) : user?.role;
  const agent = isAgentRole(displayRole);
  const fullBleed = pathname === '/inbox' || pathname === '/chat';

  return (
    <div className="flex h-dvh overflow-hidden bg-[var(--app-bg)] text-[var(--text)]">
      {agent ? (
        <Suspense
          fallback={
            <div className="hidden w-60 shrink-0 border-r border-[var(--border)] bg-white lg:block" />
          }
        >
          <AppSidebar open={navOpen} onClose={() => setNavPath(null)} />
        </Suspense>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className={`flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b border-[var(--border)] bg-white px-3 py-2 ${
            agent ? 'lg:hidden' : ''
          }`}
        >
          {agent ? (
            <>
              <button
                type="button"
                onClick={() => setNavPath(pathname)}
                className="grid h-10 w-10 place-items-center rounded-md text-[var(--text)] hover:bg-[var(--surface-secondary)]"
                aria-label="Open navigation"
              >
                <Menu className="h-5 w-5" strokeWidth={2} />
              </button>
              <Logo />
            </>
          ) : (
            <Link href="/" aria-label="ResolveAI home">
              <Logo />
            </Link>
          )}
          <div className="ml-auto flex items-center gap-2">
            {loading ? (
              <span className="text-xs text-[var(--text-secondary)]">
                Checking session…
              </span>
            ) : user ? (
              <>
                <span className="hidden max-w-40 truncate text-sm font-medium sm:inline">
                  {user.name}
                </span>
                <span className="hidden sm:inline">
                  <RoleBadge role={user.role} />
                </span>
                <DemoRoleSwitch variant="header" />
                {agent ? null : (
                  <button
                    type="button"
                    onClick={logout}
                    className="h-9 shrink-0 whitespace-nowrap rounded-md border border-[var(--border)] bg-white px-3 text-sm font-medium"
                  >
                    Sign out
                  </button>
                )}
              </>
            ) : (
              <Link
                href="/login"
                className="inline-flex h-9 items-center rounded-md bg-[var(--primary-fill)] px-3 text-sm font-semibold text-white"
              >
                Sign in
              </Link>
            )}
          </div>
        </header>
        <div
          key={user?.id ?? 'signed-out'}
          className={
            fullBleed
              ? 'flex min-h-0 flex-1 flex-col overflow-hidden'
              : 'min-h-0 flex-1 overflow-y-auto'
          }
        >
          {children}
        </div>
      </div>
    </div>
  );
}
