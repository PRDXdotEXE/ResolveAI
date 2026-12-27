'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AuthPanel } from '@/components/AuthPanel';
import { useAuth } from '@/components/AuthProvider';

export default function LoginPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace(user.role === 'CUSTOMER' ? '/chat' : '/inbox');
    }
  }, [loading, router, user]);

  if (loading) {
    return (
      <main className="grid min-h-[50vh] place-items-center text-sm text-[var(--muted)]">
        Checking your session…
      </main>
    );
  }

  if (user) {
    return (
      <main className="grid min-h-[50vh] place-items-center text-sm text-[var(--muted)]">
        Redirecting…
      </main>
    );
  }

  return (
    <main className="px-4 py-10">
      <AuthPanel />
    </main>
  );
}
