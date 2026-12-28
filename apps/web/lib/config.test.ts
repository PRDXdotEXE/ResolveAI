import { afterEach, describe, expect, it, vi } from 'vitest';
import { getApiBaseUrl, LOCAL_API_URL, PRODUCTION_API_URL } from './config';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('API base URL', () => {
  it('prefers NEXT_PUBLIC_API_URL over the environment default', () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', 'https://example.test/');
    vi.stubEnv('NODE_ENV', 'production');
    expect(getApiBaseUrl()).toBe('https://example.test');
  });

  it('defaults to the hosted Render API in production', () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', '');
    vi.stubEnv('NODE_ENV', 'production');
    expect(getApiBaseUrl()).toBe(PRODUCTION_API_URL);
  });

  it('defaults to localhost outside production', () => {
    vi.stubEnv('NEXT_PUBLIC_API_URL', '');
    vi.stubEnv('NODE_ENV', 'development');
    expect(getApiBaseUrl()).toBe(LOCAL_API_URL);
  });
});
