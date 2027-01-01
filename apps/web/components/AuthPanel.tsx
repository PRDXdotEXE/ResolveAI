'use client';

import { Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { LoginRequestSchema, RegisterRequestSchema } from '@resolveai/shared';
import { DEMO_AGENT, DEMO_CUSTOMER } from '@/lib/demo';
import { userFacingError } from '@/lib/errors';
import { useApiWake } from './ApiWakeProvider';
import { useAuth } from './AuthProvider';

type AuthTab = 'signin' | 'register';

export function AuthPanel({
  title = 'Try the demo',
  subtitle = 'Pick a role. No password needed. Reviewers usually start as the agent.',
  initialTab = 'signin',
}: {
  title?: string;
  subtitle?: string;
  initialTab?: AuthTab;
}) {
  const { login, loginDemo, register } = useAuth();
  const { state: apiState, retry } = useApiWake();
  const [tab, setTab] = useState<AuthTab>(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<'form' | 'customer' | 'agent' | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const parsed =
      tab === 'register'
        ? RegisterRequestSchema.safeParse({ name, email, password })
        : LoginRequestSchema.safeParse({ email, password });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Check the form and try again.');
      return;
    }
    setPending('form');
    try {
      if (tab === 'register') {
        await register({ name: name.trim(), email, password });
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
    setError(null);
    setPending(kind);
    try {
      await loginDemo({ role: kind === 'customer' ? 'CUSTOMER' : 'AGENT' });
    } catch (caught) {
      setError(userFacingError(caught));
    } finally {
      setPending(null);
    }
  }

  return (
    <section className="w-full">
      <div className="space-y-2">
        <h1 className="text-3xl leading-tight font-semibold tracking-tight">
          {title}
        </h1>
        <p className="text-sm leading-6 text-[var(--text-secondary)]">{subtitle}</p>
      </div>

      {apiState === 'timed_out' ? (
        <div className="mt-4 rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]">
          <p>The API did not respond in time. Retry to connect again.</p>
          <button
            type="button"
            onClick={retry}
            className="mt-2 inline-flex h-11 items-center rounded-md bg-[var(--primary-fill)] px-4 text-sm font-semibold text-white hover:bg-[var(--primary-hover)]"
          >
            Retry
          </button>
        </div>
      ) : null}

      <div className="mt-6 grid gap-3">
        <div>
          <button
            type="button"
            onClick={() => void signInDemo('agent')}
            disabled={pending !== null}
            className="h-11 w-full rounded-md bg-[var(--primary-fill)] px-3 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending === 'agent' ? 'Signing in…' : 'Sign in as Demo Agent'}
          </button>
          <p className="mt-1.5 text-center text-xs text-[var(--text-secondary)]">
            {DEMO_AGENT.name} · review and approve drafts
          </p>
        </div>
        <div>
          <button
            type="button"
            onClick={() => void signInDemo('customer')}
            disabled={pending !== null}
            className="h-11 w-full rounded-md border border-[var(--border)] bg-white px-3 text-sm font-semibold hover:border-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {pending === 'customer' ? 'Signing in…' : 'Sign in as Demo Customer'}
          </button>
          <p className="mt-1.5 text-center text-xs text-[var(--text-secondary)]">
            {DEMO_CUSTOMER.name} · write as a customer
          </p>
        </div>
      </div>

      <div className="mt-6 flex rounded-lg bg-[var(--surface-secondary)] p-1">
        <button
          type="button"
          onClick={() => setTab('signin')}
          className={`h-9 flex-1 rounded-md text-sm font-medium ${
            tab === 'signin'
              ? 'bg-white text-[var(--text)] shadow-[var(--shadow-sm)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          onClick={() => setTab('register')}
          className={`h-9 flex-1 rounded-md text-sm font-medium ${
            tab === 'register'
              ? 'bg-white text-[var(--text)] shadow-[var(--shadow-sm)]'
              : 'text-[var(--text-secondary)]'
          }`}
        >
          Register
        </button>
      </div>

      <form
        className="mt-4 space-y-3"
        onSubmit={(event) => void handleSubmit(event)}
        noValidate
      >
        {tab === 'register' ? (
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium">Name</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={100}
              autoComplete="name"
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm outline-none focus:border-[var(--primary)]"
            />
          </label>
        ) : null}
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">Email</span>
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
            autoComplete="email"
            className="h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 text-sm outline-none focus:border-[var(--primary)]"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">Password</span>
          <span className="relative block">
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={tab === 'register' ? 8 : 1}
              autoComplete={tab === 'register' ? 'new-password' : 'current-password'}
              className="h-11 w-full rounded-lg border border-[var(--border)] bg-white px-3 pr-11 text-sm outline-none focus:border-[var(--primary)]"
            />
            <button
              type="button"
              onClick={() => setShowPassword((current) => !current)}
              className="absolute top-1/2 right-2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" strokeWidth={2} />
              ) : (
                <Eye className="h-4 w-4" strokeWidth={2} />
              )}
            </button>
          </span>
        </label>
        {error ? (
          <p
            className="rounded-lg bg-[var(--danger-bg)] px-3 py-2 text-sm text-[#991B1B]"
            role="alert"
          >
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending !== null}
          className="h-11 w-full rounded-md border border-[var(--border)] bg-white px-3 text-sm font-semibold text-[var(--text)] hover:bg-[var(--surface-secondary)] disabled:cursor-not-allowed disabled:opacity-60"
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
      <p className="mt-4 text-center text-sm text-[var(--text-secondary)]">
        {tab === 'register' ? (
          <Link href="/login" className="font-medium text-[var(--primary-hover)]">
            Already have an account? Sign in
          </Link>
        ) : (
          <Link href="/register" className="font-medium text-[var(--primary-hover)]">
            Need an account? Register
          </Link>
        )}
      </p>
    </section>
  );
}
