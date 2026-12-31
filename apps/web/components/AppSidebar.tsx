'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  FileText,
  Inbox,
  LogOut,
  MessagesSquare,
  Settings,
  GraduationCap,
  Sparkles,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useAuth } from './AuthProvider';
import { Avatar } from './Avatar';
import { DemoRoleSwitch } from './DemoRoleSwitch';
import { Logo } from './Logo';
import { RoleBadge } from './StatusBadge';
import { inboxCounts } from '@/lib/inbox-filters';
import { listAllConversations } from '@/lib/list-all';

type CountKey = 'inbox' | 'assigned' | 'unassigned' | 'all';

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  countKey?: CountKey;
  queue: string | null;
};

const workspace: NavItem[] = [
  { href: '/inbox', label: 'Inbox', icon: Inbox, countKey: 'inbox', queue: null },
  {
    href: '/inbox?queue=assigned',
    label: 'Assigned to Me',
    icon: UserRound,
    countKey: 'assigned',
    queue: 'assigned',
  },
  {
    href: '/inbox?queue=unassigned',
    label: 'Unassigned',
    icon: Users,
    countKey: 'unassigned',
    queue: 'unassigned',
  },
  {
    href: '/inbox?queue=all',
    label: 'All Conversations',
    icon: MessagesSquare,
    countKey: 'all',
    queue: 'all',
  },
];

const knowledge: NavItem[] = [
  { href: '/knowledge', label: 'Knowledge Base', icon: BookOpen, queue: null },
  { href: '/knowledge#documents', label: 'Documents', icon: FileText, queue: null },
];

const intelligence: NavItem[] = [
  { href: '/evals', label: 'Evaluations', icon: Sparkles, queue: null },
  { href: '/analytics', label: 'Analytics', icon: BarChart3, queue: null },
  { href: '/learning', label: 'Learning', icon: GraduationCap, queue: null },
];

const management: NavItem[] = [
  { href: '/settings#team', label: 'Team', icon: Users, queue: null },
  { href: '/settings', label: 'Settings', icon: Settings, queue: null },
];

export function AppSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user, token, logout } = useAuth();
  const [hash, setHash] = useState('');
  const [counts, setCounts] = useState<Record<CountKey, string> | null>(null);

  useEffect(() => {
    const sync = () => setHash(window.location.hash);
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [pathname]);

  useEffect(() => {
    if (!token || !user) {
      return;
    }
    let cancelled = false;
    async function load() {
      try {
        const page = await listAllConversations(token!);
        if (cancelled || !user) {
          return;
        }
        const next = inboxCounts(page.conversations, user.id);
        const suffix = page.complete ? '' : '+';
        setCounts({
          inbox: `${next.inbox}${suffix}`,
          assigned: `${next.assigned}${suffix}`,
          unassigned: `${next.unassigned}${suffix}`,
          all: `${next.all}${suffix}`,
        });
      } catch {
        if (!cancelled) {
          setCounts(null);
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token, user]);

  const queue = searchParams.get('queue');

  function active(item: NavItem) {
    const url = new URL(item.href, 'http://resolveai.local');
    if (url.pathname !== pathname) {
      return false;
    }
    if (url.pathname === '/inbox') {
      return (queue ?? null) === item.queue;
    }
    if (url.hash) {
      return hash === url.hash;
    }
    if (url.pathname === '/knowledge') {
      return hash !== '#documents';
    }
    if (url.pathname === '/settings') {
      return hash !== '#team';
    }
    return true;
  }

  return (
    <>
      {open ? (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          aria-label="Close navigation"
          onClick={onClose}
        />
      ) : null}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex h-dvh w-60 flex-col border-r border-[var(--border)] bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4">
          <Link href="/" aria-label="ResolveAI home">
            <Logo />
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-md text-[var(--text-secondary)] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        </div>
        <nav
          className="min-h-0 flex-1 space-y-5 overflow-y-auto px-3 pb-4"
          aria-label="Workspace"
        >
          <NavGroup
            label="Workspace"
            items={workspace}
            active={active}
            counts={counts}
          />
          <NavGroup
            label="Knowledge"
            items={knowledge}
            active={active}
            counts={counts}
          />
          <NavGroup
            label="Intelligence"
            items={intelligence}
            active={active}
            counts={counts}
          />
          <NavGroup
            label="Management"
            items={management}
            active={active}
            counts={counts}
          />
        </nav>
        {user ? (
          <div className="border-t border-[var(--border)] p-3">
            <div className="flex items-center gap-2.5 rounded-xl px-1 py-1">
              <Avatar label={user.name} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{user.name}</p>
                <div className="mt-1">
                  <RoleBadge role={user.role} />
                </div>
              </div>
            </div>
            <DemoRoleSwitch />
            <button
              type="button"
              onClick={logout}
              className="mt-2 flex h-10 w-full items-center gap-2 rounded-md px-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text)]"
            >
              <LogOut className="h-4 w-4" strokeWidth={2} aria-hidden />
              Sign out
            </button>
          </div>
        ) : null}
      </aside>
    </>
  );
}

function NavGroup({
  label,
  items,
  active,
  counts,
}: {
  label: string;
  items: NavItem[];
  active: (item: NavItem) => boolean;
  counts: Record<CountKey, string> | null;
}) {
  return (
    <div>
      <p className="px-2 text-[11px] font-semibold tracking-[0.14em] text-[var(--text-muted)] uppercase">
        {label}
      </p>
      <ul className="mt-1.5 space-y-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = active(item);
          const count = item.countKey && counts ? counts[item.countKey] : null;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                className={`flex h-9 items-center gap-2.5 rounded-md px-2 text-sm font-medium ${
                  isActive
                    ? 'bg-[var(--primary-light)] text-[var(--primary-hover)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text)]'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${isActive ? 'text-[var(--primary-hover)]' : ''}`}
                  strokeWidth={2}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 truncate">{item.label}</span>
                {count ? (
                  <span
                    className={`rounded-full px-1.5 text-[11px] font-semibold ${
                      isActive
                        ? 'bg-white text-[var(--primary-hover)]'
                        : 'bg-[var(--surface-secondary)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {count}
                  </span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
