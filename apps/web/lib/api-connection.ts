export type ApiConnectionState = 'connected' | 'waking' | 'timed_out';

export const API_WAKE_TIMEOUT_MS = 120_000;
export const API_WAKE_POLL_MS = 1_500;
export const API_REQUEST_TIMEOUT_MS = 120_000;
type Listener = () => void;

let state: ApiConnectionState = 'waking';
let wakeStartedAt = 0;
let wakeLoop: Promise<boolean> | null = null;
const listeners = new Set<Listener>();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

function setState(next: ApiConnectionState): void {
  if (state === next) {
    return;
  }
  state = next;
  emit();
}

export function getApiConnectionState(): ApiConnectionState {
  return state;
}

export function subscribeApiConnection(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function markApiConnected(): void {
  wakeLoop = null;
  wakeStartedAt = 0;
  setState('connected');
}

export function markApiTimedOut(): void {
  wakeLoop = null;
  setState('timed_out');
}

export function noteApiUnreachable(): void {
  if (state === 'connected' || state === 'timed_out') {
    wakeStartedAt = Date.now();
  } else if (wakeStartedAt === 0) {
    wakeStartedAt = Date.now();
  }
  setState('waking');
  void ensureApiConnection();
}

export function retryApiConnection(): Promise<boolean> {
  wakeLoop = null;
  wakeStartedAt = Date.now();
  setState('waking');
  return ensureApiConnection();
}

export function resetApiConnectionForTests(
  next: ApiConnectionState = 'waking',
): void {
  state = next;
  wakeStartedAt = 0;
  wakeLoop = null;
}

async function probeHealth(timeoutMs: number): Promise<boolean> {
  const { getApiBaseUrl } = await import('./config');
  const url = new URL('/health', `${getApiBaseUrl()}/`);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!response.ok) {
      return false;
    }
    const payload: unknown = await response.json();
    return (
      typeof payload === 'object' &&
      payload !== null &&
      'status' in payload &&
      payload.status === 'ok'
    );
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function ensureApiConnection(
  timeoutMs = API_WAKE_TIMEOUT_MS,
): Promise<boolean> {
  if (state === 'timed_out') {
    return false;
  }

  if (state === 'connected') {
    const ok = await probeHealth(Math.min(timeoutMs, 8_000));
    if (ok) {
      markApiConnected();
      return true;
    }
    noteApiUnreachable();
  }

  if (wakeLoop) {
    return wakeLoop;
  }

  if (wakeStartedAt === 0) {
    wakeStartedAt = Date.now();
  }
  setState('waking');

  wakeLoop = (async () => {
    const deadline = wakeStartedAt + timeoutMs;
    while (Date.now() < deadline) {
      const remaining = Math.max(250, deadline - Date.now());
      const ok = await probeHealth(Math.min(8_000, remaining));
      if (ok) {
        markApiConnected();
        return true;
      }
      const waitMs = Math.min(API_WAKE_POLL_MS, Math.max(0, deadline - Date.now()));
      if (waitMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }
    markApiTimedOut();
    return false;
  })();

  return wakeLoop;
}

export async function waitForApiConnection(
  timeoutMs = API_WAKE_TIMEOUT_MS,
): Promise<boolean> {
  if (state === 'connected') {
    return true;
  }
  return ensureApiConnection(timeoutMs);
}
