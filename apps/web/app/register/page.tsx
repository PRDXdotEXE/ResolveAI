'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AuthLayout } from '@/components/AuthLayout';
import { AuthPanel } from '@/components/AuthPanel';
import { useAuth } from '@/components/AuthProvider';

export default function RegisterPage() {
  const { user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.replace(user.role === 'CUSTOMER' ? '/chat' : '/inbox');
    }
  }, [loading, router, user]);

  if (loading || user) {
    return (
      <main className="grid min-h-screen place-items-center bg-white px-6 text-center text-sm text-[var(--text-secondary)]">
        {loading
          ? 'Checking your session… If the API is asleep, this can take up to a minute on the free tier.'
          : 'Redirecting…'}
      </main>
    );
  }

  return (
    <AuthLayout>
      <AuthPanel
        initialTab="register"
        title="Create your ResolveAI account"
        subtitle="Register with email, or step into the demo workspace as Casey Customer or Alex Agent."
      />
    </AuthLayout>
  );
}
