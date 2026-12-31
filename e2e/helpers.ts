import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const MOCK_API_URL = process.env.E2E_API_URL ?? 'http://127.0.0.1:4010';
export const LIVE_E2E = process.env.E2E_LIVE === '1';

export function uniqueLabel(prefix: string): string {
  return `${prefix} ${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export async function resetMockApi(request: APIRequestContext): Promise<void> {
  if (LIVE_E2E) {
    return;
  }
  const response = await request.post(`${MOCK_API_URL}/__e2e/reset`);
  expect(response.status()).toBe(204);
}

export async function loginAsDemoCustomer(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in as Demo Customer' }).click();
  await expect(page).toHaveURL(/\/chat(?:\?|$)/);
  await expect(page.getByRole('heading', { name: 'Your conversations' })).toBeVisible();
}

export async function loginAsDemoAgent(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Sign in as Demo Agent' }).click();
  await expect(page).toHaveURL(/\/inbox(?:\?|$)/);
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible();
}

export async function signOut(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('link', { name: 'Sign in' })).toBeVisible();
}
