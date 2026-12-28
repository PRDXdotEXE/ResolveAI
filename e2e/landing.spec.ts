import { expect, test } from '@playwright/test';
import { resetMockApi } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetMockApi(request);
});

test('landing page shows live API health and primary navigation', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', {
      name: 'Smarter Support. Always in Control.',
    }),
  ).toBeVisible();
  await expect(page.locator('[data-surface="dark-landing"]')).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor),
    )
    .toBe('rgb(11, 15, 26)');
  await expect
    .poll(async () =>
      page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    )
    .toBe('rgb(11, 15, 26)');
  await expect(page.getByText('AI that assists. Never takes over.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Live API status' })).toBeVisible();
  await expect(page.getByText('API live').first()).toBeVisible();
  await expect(page.getByText('Postgres')).toBeVisible();
  await expect(page.getByText('pgvector')).toBeVisible();
  await expect(page.getByText('enabled')).toBeVisible();

  await page.getByRole('link', { name: 'Open Customer Chat' }).click();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(page.getByRole('heading', { name: 'Customer Chat' })).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    )
    .toBe('rgb(248, 250, 252)');

  await page.goto('/');
  await page.getByRole('link', { name: 'Open Agent Inbox' }).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(page.getByRole('heading', { name: 'Agent Inbox' })).toBeVisible();

  await page.goto('/');
  await page.getByRole('link', { name: 'Open Evals' }).click();
  await expect(page).toHaveURL(/\/evals$/);
  await expect(page.getByRole('heading', { name: 'Evals' })).toBeVisible();

  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole('button', { name: 'Sign in as Demo Customer' }),
  ).toBeVisible();
});
