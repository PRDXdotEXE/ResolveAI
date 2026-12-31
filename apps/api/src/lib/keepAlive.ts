export const DEFAULT_KEEP_ALIVE_INTERVAL_MS = 720_000;
export const KEEP_ALIVE_TIMEOUT_MS = 30_000;
export const KEEP_ALIVE_BOOT_DELAY_MS = 5_000;

export type KeepAliveHandle = {
  stop: () => void;
};

export type KeepAliveConfig = {
  enabled: boolean;
  healthUrl: string | null;
  intervalMs: number;
};

export type StartKeepAliveOptions = {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  bootDelayMs?: number;
  timeoutMs?: number;
  log?: (line: string) => void;
};

export function readKeepAliveConfig(
  env: NodeJS.ProcessEnv = process.env,
): KeepAliveConfig {
  const intervalMs = readIntervalMs(env.KEEP_ALIVE_INTERVAL_MS);
  const healthUrl = readPublicHealthUrl(env);
  const enabled =
    env.NODE_ENV === 'production' &&
    env.KEEP_ALIVE_ENABLED !== 'false' &&
    healthUrl !== null;

  return { enabled, healthUrl, intervalMs };
}

export function startKeepAlive(
  options: StartKeepAliveOptions = {},
): KeepAliveHandle | null {
  const env = options.env ?? process.env;
  const config = readKeepAliveConfig(env);
  if (!config.enabled || !config.healthUrl) {
    return null;
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? KEEP_ALIVE_TIMEOUT_MS;
  const bootDelayMs = options.bootDelayMs ?? KEEP_ALIVE_BOOT_DELAY_MS;
  const log = options.log ?? ((line: string) => console.log(line));
  const healthUrl = config.healthUrl;

  let stopped = false;
  let inFlight = false;
  let bootTimer: ReturnType<typeof setTimeout> | undefined;
  let intervalTimer: ReturnType<typeof setInterval> | undefined;
  let activeController: AbortController | undefined;

  const ping = async () => {
    if (stopped || inFlight) {
      return;
    }
    inFlight = true;
    const controller = new AbortController();
    activeController = controller;
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(healthUrl, {
        method: 'GET',
        signal: controller.signal,
      });
      if (!response.ok) {
        log(`Keep-alive ping failed: HTTP ${response.status}`);
      } else {
        log(`Keep-alive ping ok: HTTP ${response.status}`);
      }
    } catch {
      log('Keep-alive ping failed');
    } finally {
      clearTimeout(timeout);
      if (activeController === controller) {
        activeController = undefined;
      }
      inFlight = false;
    }
  };

  bootTimer = setTimeout(() => {
    void ping();
  }, bootDelayMs);
  bootTimer.unref();

  intervalTimer = setInterval(() => {
    void ping();
  }, config.intervalMs);
  intervalTimer.unref();

  return {
    stop() {
      stopped = true;
      if (bootTimer) {
        clearTimeout(bootTimer);
        bootTimer = undefined;
      }
      if (intervalTimer) {
        clearInterval(intervalTimer);
        intervalTimer = undefined;
      }
      activeController?.abort();
    },
  };
}

function readIntervalMs(raw: string | undefined): number {
  if (!raw?.trim()) {
    return DEFAULT_KEEP_ALIVE_INTERVAL_MS;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_KEEP_ALIVE_INTERVAL_MS;
  }
  return parsed;
}

function readPublicHealthUrl(env: NodeJS.ProcessEnv): string | null {
  const raw = env.KEEP_ALIVE_URL?.trim() || env.RENDER_EXTERNAL_URL?.trim();
  if (!raw) {
    return null;
  }

  try {
    const base = new URL(raw);
    if (base.protocol !== 'https:') {
      return null;
    }
    if (isLoopbackHost(base.hostname)) {
      return null;
    }
    return new URL('/health', `${base.origin}/`).toString();
  } catch {
    return null;
  }
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}
