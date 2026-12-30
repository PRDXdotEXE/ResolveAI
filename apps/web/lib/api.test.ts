import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, warmApi } from './api';
import { ApiClientError } from './errors';

afterEach(() => {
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
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('Bad Gateway', { status: 502 }))
      .mockResolvedValueOnce(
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
      );
    vi.stubGlobal('fetch', fetchMock);

    const result = await api.auth.demoLogin({ role: 'CUSTOMER' });
    expect(result.user.email).toBe('casey@resolveai.demo');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('warms the API with a fire-and-forget health request', async () => {
    const fetchMock = vi.fn(async () => jsonResponse(200, { status: 'ok' }));
    vi.stubGlobal('fetch', fetchMock);
    warmApi();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const firstCall = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(firstCall[0])).toContain('/health');
  });

  it('accepts a 503 health payload as a typed status card', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        jsonResponse(503, {
          status: 'error',
          db: 'down',
          pgvector: false,
        }),
      ),
    );

    await expect(api.health.get()).resolves.toEqual({
      status: 'error',
      db: 'down',
      pgvector: false,
    });
  });
});

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
