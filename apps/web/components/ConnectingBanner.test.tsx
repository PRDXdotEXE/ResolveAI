/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ApiWakeProvider } from './ApiWakeProvider';
import {
  markApiTimedOut,
  resetApiConnectionForTests,
} from '@/lib/api-connection';

afterEach(() => {
  cleanup();
  resetApiConnectionForTests('connected');
  vi.unstubAllGlobals();
});

describe('API wake provider', () => {
  it('does not render a top Connecting banner while the API is waking', async () => {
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

    expect(await screen.findByText('Sign in')).toBeVisible();
    expect(screen.queryByText('Connecting…')).not.toBeInTheDocument();
    expect(
      screen.queryByText('The free-tier API may be waking. This can take up to two minutes.'),
    ).not.toBeInTheDocument();
  });

  it('does not render a top Retry banner after the wake timeout', () => {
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

    expect(screen.getByText('Sign in')).toBeVisible();
    expect(
      screen.queryByText('The API did not respond in time. Retry to connect again.'),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });
});
