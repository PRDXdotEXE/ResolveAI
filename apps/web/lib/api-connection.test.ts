import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ensureApiConnection,
  getApiConnectionState,
  resetApiConnectionForTests,
  retryApiConnection,
} from './api-connection';

afterEach(() => {
  resetApiConnectionForTests();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('API connection wake state', () => {
  it('moves from waking to connected when /health returns ok', async () => {
    resetApiConnectionForTests('waking');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(200, { status: 'ok' })),
    );

    await expect(ensureApiConnection(1_000)).resolves.toBe(true);
    expect(getApiConnectionState()).toBe('connected');
  });

  it('times out when /health never recovers', async () => {
    resetApiConnectionForTests('waking');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(502, { error: 'Bad Gateway' })),
    );

    await expect(ensureApiConnection(40)).resolves.toBe(false);
    expect(getApiConnectionState()).toBe('timed_out');
  });

  it('treats a live socket or REST success as connected without another health wait', async () => {
    resetApiConnectionForTests('waking');
    const { markApiConnected } = await import('./api-connection');
    markApiConnected();
    expect(getApiConnectionState()).toBe('connected');
  });

  it('retries from timed_out and connects after the API wakes', async () => {
    resetApiConnectionForTests('timed_out');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(502, { error: 'Bad Gateway' }))
      .mockResolvedValue(jsonResponse(200, { status: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(retryApiConnection()).resolves.toBe(true);
    expect(getApiConnectionState()).toBe('connected');
  });
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
