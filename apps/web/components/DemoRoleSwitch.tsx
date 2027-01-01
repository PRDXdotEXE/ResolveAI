'use client';

import { ArrowLeftRight } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { demoSwitchHref, readConversationParam } from '@/lib/conversation-route';
import { demoSwitchTarget, isDemoAccount } from '@/lib/demo';
import { userFacingError } from '@/lib/errors';
import { useAuth } from './AuthProvider';

export function DemoRoleSwitch({
  variant = 'sidebar',
}: {
  variant?: 'sidebar' | 'header';
}) {
  const {
    user,
    loginDemo,
    switchingDemo,
    beginDemoSwitch,
    endDemoSwitch,
  } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const targetRole = demoSwitchTarget(user?.role);
  const visible = Boolean(user && isDemoAccount(user) && targetRole);

  useEffect(() => {
    if (!switchingDemo || !user || !targetRole) {
      return;
    }
    const dest = user.role === 'CUSTOMER' ? '/chat' : '/inbox';
    if (pathname === dest) {
      endDemoSwitch();
    }
  }, [endDemoSwitch, pathname, switchingDemo, targetRole, user]);

  if (!visible || !user || !targetRole) {
    return null;
  }

  const label =
    pending || switchingDemo
      ? 'Switching…'
      : targetRole === 'CUSTOMER'
        ? 'View as Customer'
        : 'View as Agent';

  async function onSwitch() {
    if (!targetRole || pending || switchingDemo) {
      return;
    }
    setPending(true);
    setError(null);
    beginDemoSwitch();
    try {
      const conversationId = readConversationParam(window.location.search);
      await loginDemo({ role: targetRole });
      router.replace(demoSwitchHref(targetRole, conversationId));
    } catch (caught) {
      setError(userFacingError(caught));
      endDemoSwitch();
    } finally {
      setPending(false);
    }
  }

  const buttonClass =
    variant === 'header'
      ? 'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--border)] bg-white px-3 text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-secondary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-60'
      : 'mt-2 flex h-10 w-full items-center gap-2 rounded-md px-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--text)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-60';

  return (
    <div className={variant === 'header' ? 'flex flex-col items-end' : ''}>
      <button
        type="button"
        onClick={() => void onSwitch()}
        disabled={pending || switchingDemo}
        aria-busy={pending || switchingDemo}
        className={buttonClass}
      >
        <ArrowLeftRight className="h-4 w-4" strokeWidth={2} aria-hidden />
        {label}
      </button>
      {error ? (
        <p
          role="alert"
          className={`mt-1 text-xs text-[#991B1B] ${variant === 'header' ? 'max-w-48 text-right' : 'px-2'}`}
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
