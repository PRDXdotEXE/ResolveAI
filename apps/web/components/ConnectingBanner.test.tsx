/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiWakeProvider } from './ApiWakeProvider';
import {
  markApiConnected,
  markApiTimedOut,
  resetApiConnectionForTests,
} from '@/lib/api-connection';

vi.mock('next/navigation', () => ({
  usePathname: () => '/login',
}));

afterEach(() => {
  cleanup();
  resetApiConnectionForTests('connected');
  vi.unstubAllGlobals();
});

describe('Connecting banner', () => {
  it('shows Connecting… while the API is waking', async () => {
    resetApiConnectionForTests('waking');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Promise(() => undefined)),
    );

    render(
      <ApiWakeProvider>
        <p>Sign in</p>
      </ApiWakeProvider>,
    );

    expect(await screen.findByText('Connecting…')).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('shows a Retry button after the wake timeout', async () => {
    resetApiConnectionForTests('timed_out');
    markApiTimedOut();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 })),
    );

    render(
      <ApiWakeProvider>
        <p>Sign in</p>
      </ApiWakeProvider>,
    );

    expect(
      screen.getByText('The API did not respond in time. Retry to connect again.'),
    ).toBeVisible();

    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Sign in')).toBeVisible();
  });

  it('hides the banner once the API is connected', () => {
    resetApiConnectionForTests('connected');
    markApiConnected();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200 })),
    );

    render(
      <ApiWakeProvider>
        <p>Sign in</p>
      </ApiWakeProvider>,
    );

    expect(screen.queryByText('Connecting…')).not.toBeInTheDocument();
  });
});
