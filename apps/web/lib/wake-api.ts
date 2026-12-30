import { api } from './api';

const WAKE_BUDGET_MS = 90_000;
const WAKE_RETRY_MS = [500, 1000, 2000, 3000, 5000, 8000];

function delay(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Ping /health until the API answers or the cold-start budget is exhausted. */
export async function wakeApi(budgetMs = WAKE_BUDGET_MS): Promise<boolean> {
  const started = Date.now();
  let attempt = 0;

  while (Date.now() - started < budgetMs) {
    try {
      const health = await api.health.get();
      if (health.status === 'ok') {
        return true;
      }
    } catch {
      // Render returns 502/network errors while a free instance is spinning up.
    }

    const wait = WAKE_RETRY_MS[Math.min(attempt, WAKE_RETRY_MS.length - 1)] ?? 8000;
    attempt += 1;
    if (Date.now() - started + wait >= budgetMs) {
      break;
    }
    await delay(wait);
  }

  return false;
}
