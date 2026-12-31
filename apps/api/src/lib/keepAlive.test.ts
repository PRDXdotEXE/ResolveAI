import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_KEEP_ALIVE_INTERVAL_MS,
  readKeepAliveConfig,
  startKeepAlive,
} from './keepAlive.js';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const productionEnv = {
  NODE_ENV: 'production',
  RENDER_EXTERNAL_URL: 'https://resolveai-api-oej8.onrender.com',
};

describe('readKeepAliveConfig', () => {
  it('enables the public Render health URL in production', () => {
    expect(readKeepAliveConfig(productionEnv)).toEqual({
      enabled: true,
      healthUrl: 'https://resolveai-api-oej8.onrender.com/health',
      intervalMs: DEFAULT_KEEP_ALIVE_INTERVAL_MS,
    });
  });

  it('prefers KEEP_ALIVE_URL over RENDER_EXTERNAL_URL', () => {
    expect(
      readKeepAliveConfig({
        ...productionEnv,
        KEEP_ALIVE_URL: 'https://api.example.test',
      }).healthUrl,
    ).toBe('https://api.example.test/health');
  });

  it('stays disabled outside production, when flagged off, or without a public URL', () => {
    expect(readKeepAliveConfig({ ...productionEnv, NODE_ENV: 'test' }).enabled).toBe(
      false,
    );
    expect(
      readKeepAliveConfig({ ...productionEnv, NODE_ENV: 'development' }).enabled,
    ).toBe(false);
    expect(
      readKeepAliveConfig({ ...productionEnv, KEEP_ALIVE_ENABLED: 'false' }).enabled,
    ).toBe(false);
    expect(readKeepAliveConfig({ NODE_ENV: 'production' }).enabled).toBe(false);
    expect(
      readKeepAliveConfig({
        NODE_ENV: 'production',
        KEEP_ALIVE_URL: 'http://localhost:4000',
      }).enabled,
    ).toBe(false);
  });

  it('reads KEEP_ALIVE_INTERVAL_MS and falls back when the value is invalid', () => {
    expect(
      readKeepAliveConfig({ ...productionEnv, KEEP_ALIVE_INTERVAL_MS: '60000' })
        .intervalMs,
    ).toBe(60_000);
    expect(
      readKeepAliveConfig({ ...productionEnv, KEEP_ALIVE_INTERVAL_MS: 'nope' })
        .intervalMs,
    ).toBe(DEFAULT_KEEP_ALIVE_INTERVAL_MS);
  });
});

describe('startKeepAlive', () => {
  it('does not start a timer when keep-alive is disabled', () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn();
    expect(
      startKeepAlive({
        env: { NODE_ENV: 'test', RENDER_EXTERNAL_URL: productionEnv.RENDER_EXTERNAL_URL },
        fetchImpl,
      }),
    ).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('pings shortly after boot and then on the configured interval', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => new Response('{"status":"ok"}', { status: 200 }));
    const log = vi.fn();
    const handle = startKeepAlive({
      env: { ...productionEnv, KEEP_ALIVE_INTERVAL_MS: '12000' },
      fetchImpl,
      bootDelayMs: 50,
      log,
    });

    expect(handle).not.toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(50);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const firstCall = fetchImpl.mock.calls.at(0) as unknown as [string] | undefined;
    expect(firstCall?.[0]).toBe('https://resolveai-api-oej8.onrender.com/health');

    await vi.advanceTimersByTimeAsync(12_000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    handle?.stop();
    await vi.advanceTimersByTimeAsync(12_000);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('logs a failure and keeps running when fetch throws', async () => {
    vi.useFakeTimers();
    const fetchImpl = vi.fn(async () => {
      throw new Error('network down');
    });
    const log = vi.fn();
    const handle = startKeepAlive({
      env: productionEnv,
      fetchImpl,
      bootDelayMs: 10,
      log,
    });

    await vi.advanceTimersByTimeAsync(10);
    expect(log).toHaveBeenCalledWith('Keep-alive ping failed');
    expect(handle).not.toBeNull();

    handle?.stop();
  });

  it('does not overlap a ping that is still in flight', async () => {
    vi.useFakeTimers();
    let release: (() => void) | undefined;
    const fetchImpl = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          release = () => resolve(new Response('{"status":"ok"}', { status: 200 }));
        }),
    );
    const handle = startKeepAlive({
      env: { ...productionEnv, KEEP_ALIVE_INTERVAL_MS: '1000' },
      fetchImpl,
      bootDelayMs: 10,
      timeoutMs: 30_000,
    });

    await vi.advanceTimersByTimeAsync(10);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(fetchImpl).toHaveBeenCalledTimes(1);

    release?.();
    await Promise.resolve();
    handle?.stop();
  });
});
