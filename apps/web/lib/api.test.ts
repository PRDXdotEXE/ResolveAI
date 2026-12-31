import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, warmApi } from './api';
import {
  getApiConnectionState,
  resetApiConnectionForTests,
} from './api-connection';
import { ApiClientError } from './errors';

afterEach(() => {
  resetApiConnectionForTests('connected');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('typed API client', () => {
  it('logs in and returns the shared auth contract', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(200, {
          token: 'jwt-token',
          user: {
            id: 'u1',
            email: 'casey@resolveai.demo',
            name: 'Casey Customer',
            role: 'CUSTOMER',
            createdAt: '2026-12-27T10:00:00.000Z',
          },
        }),
      ),
    );

    const result = await api.auth.login({
      email: 'casey@example.com',
      password: 'password123',
    });
    expect(result.token).toBe('jwt-token');
    expect(result.user.role).toBe('CUSTOMER');
  });

  it('turns API error payloads into ApiClientError', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(401, {
          error: { code: 'UNAUTHORIZED', message: 'Invalid email or password' },
        }),
      ),
    );

    await expect(
      api.auth.login({ email: 'casey@resolveai.demo', password: 'wrong-password' }),
    ).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 401,
      code: 'UNAUTHORIZED',
    } satisfies Partial<ApiClientError>);
  });

  it('lists eval cases through the typed client', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(200, {
          cases: [
            {
              id: 'case_1',
              name: 'Refund window',
              question: 'Can I get a refund?',
              expectedBehavior: 'ANSWER',
              expectedDocTitle: 'Refund Policy',
              expectedKeyPoints: ['14 days'],
              category: 'CORE',
              createdAt: '2026-12-28T10:00:00.000Z',
              updatedAt: '2026-12-28T10:00:00.000Z',
            },
          ],
        }),
      ),
    );

    const result = await api.evals.listCases('jwt-token');
    expect(result.cases).toHaveLength(1);
    expect(result.cases[0]?.expectedDocTitle).toBe('Refund Policy');
  });

  it('retries a transient demo login failure once', async () => {
    const fetchMock = vi.fn(async (input: URL | RequestInfo) => {
      const url = String(input);
      if (url.includes('/health')) {
        return jsonResponse(200, { status: 'ok' });
      }
      const demoCalls = fetchMock.mock.calls.filter((call) =>
        String(call[0]).includes('/api/auth/demo'),
      ).length;
      if (demoCalls === 1) {
        return new Response('Bad Gateway', { status: 502 });
      }
      return jsonResponse(200, {
        token: 'jwt-token',
        user: {
          id: 'u1',
          email: 'casey@resolveai.demo',
          name: 'Casey Customer',
          role: 'CUSTOMER',
          createdAt: '2026-12-27T10:00:00.000Z',
        },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await api.auth.demoLogin({ role: 'CUSTOMER' });
    expect(result.user.email).toBe('casey@resolveai.demo');
    expect(
      fetchMock.mock.calls.filter((call) => String(call[0]).includes('/api/auth/demo')),
    ).toHaveLength(2);
  });

  it('warms the API with a fire-and-forget health request', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { status: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);
    warmApi();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(firstCall[0])).toContain('/health');
  });

  it('reads the liveness health payload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(200, { status: 'ok' })),
    );

    await expect(api.health.get()).resolves.toEqual({ status: 'ok' });
  });

  it('marks the API connected after a successful application response', async () => {
    resetApiConnectionForTests('waking');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(200, {
          token: 'jwt-token',
          user: {
            id: 'u1',
            email: 'casey@resolveai.demo',
            name: 'Casey Customer',
            role: 'CUSTOMER',
            createdAt: '2026-12-27T10:00:00.000Z',
          },
        }),
      ),
    );

    await api.auth.demoLogin({ role: 'CUSTOMER' });
    expect(getApiConnectionState()).toBe('connected');
  });

  it('does not automatically resend a message after a transient failure', async () => {
    const fetchMock = vi.fn(async () => new Response('Bad Gateway', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      api.conversations.sendMessage('jwt-token', 'c1', {
        body: 'Need a refund',
        clientMessageId: 'm1',
      }),
    ).rejects.toMatchObject({ status: 502 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('does not automatically resend draft generation after a transient failure', async () => {
    const fetchMock = vi.fn(async () => new Response('Bad Gateway', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.drafts.generate('jwt-token', 'c1')).rejects.toMatchObject({
      status: 502,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
