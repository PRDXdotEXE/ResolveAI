'use client';

import { useState, type FormEvent } from 'react';
import { DEMO_AGENT, DEMO_CUSTOMER } from '@/lib/demo';
import { userFacingError } from '@/lib/errors';
import { useAuth } from './AuthProvider';

type AuthTab = 'signin' | 'register';

export function AuthPanel({
  title = 'Sign in to ResolveAI',
  subtitle = 'Use a demo account to try customer chat or the agent inbox in seconds.',
}: {
  title?: string;
  subtitle?: string;
}) {
  const { login, register } = useAuth();
  const [tab, setTab] = useState<AuthTab>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<'form' | 'customer' | 'agent' | null>(
    null,
  );

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPending('form');
    try {
      if (tab === 'register') {
        await register({ name, email, password });
      } else {
        await login({ email, password });
      }
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setPending(null);
    }
  }

  async function signInDemo(kind: 'customer' | 'agent') {
    const account = kind === 'customer' ? DEMO_CUSTOMER : DEMO_AGENT;
    setError(null);
    setPending(kind);
    try {
      await login({ email: account.email, password: account.password });
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="mx-auto w-full max-w-md rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-6 shadow-sm">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-sm leading-6 text-[var(--muted)]">{subtitle}</p>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => void signInDemo('customer')}
          disabled={pending !== null}
          className="rounded-xl bg-[var(--accent)] px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-[var(--accent-strong)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending === 'customer' ? 'Signing in…' : 'Sign in as Demo Customer'}
        </button>
        <button
          type="button"
          onClick={() => void signInDemo('agent')}
          disabled={pending !== null}
          className="rounded-xl border border-[var(--line)] bg-white px-3 py-2.5 text-sm font-semibold transition hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending === 'agent' ? 'Signing in…' : 'Sign in as Demo Agent'}
        </button>
      </div>

      <div className="mt-6 flex rounded-xl bg-[var(--background)] p-1">
        <button
          type="button"
          onClick={() => setTab('signin')}
          className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
            tab === 'signin' ? 'bg-white shadow-sm' : 'text-[var(--muted)]'
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => setTab('register')}
          className={`flex-1 rounded-lg px-3 py-2 text-sm font-medium ${
            tab === 'register' ? 'bg-white shadow-sm' : 'text-[var(--muted)]'
          }`}
        >
          Register
        </button>
      </div>

      <form className="mt-4 space-y-3" onSubmit={(event) => void handleSubmit(event)}>
        {tab === 'register' ? (
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
              className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 outline-none focus:border-[var(--accent)]"
            />
          </label>
        ) : null}
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 outline-none focus:border-[var(--accent)]"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Password</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
            minLength={tab === 'register' ? 8 : 1}
            className="w-full rounded-xl border border-[var(--line)] bg-white px-3 py-2 outline-none focus:border-[var(--accent)]"
          />
        </label>
        {error ? (
          <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>
        ) : null}
        <button
          type="submit"
          disabled={pending !== null}
          className="w-full rounded-xl bg-[var(--foreground)] px-3 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {pending === 'form'
            ? tab === 'register'
              ? 'Creating account…'
              : 'Signing in…'
            : tab === 'register'
              ? 'Create account'
              : 'Sign in'}
        </button>
      </form>
    </section>
  );
}
