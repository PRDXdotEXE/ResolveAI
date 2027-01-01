import { expect, test } from '@playwright/test';
import { resetMockApi } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetMockApi(request);
});

test('landing page shows live API health and primary navigation', async ({ page }) => {
  await page.goto('/');

  await expect(
    page.getByRole('heading', {
      name: 'AI drafts the reply. A person sends it.',
    }),
  ).toBeVisible();
  await expect(page.locator('[data-surface="landing"]')).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor),
    )
    .toBe('rgb(246, 245, 242)');
  await expect
    .poll(async () =>
      page.evaluate(() => getComputedStyle(document.body).backgroundColor),
    )
    .toBe('rgb(246, 245, 242)');
  await expect(page.getByRole('heading', { name: 'How it works' })).toBeVisible();
  await expect(page.getByLabel('See how it feels')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'See how it feels' })).toBeVisible();
  await expect(page.getByText('API live').first()).toBeVisible();

  await page.getByRole('link', { name: 'Try the demo' }).first().click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(
    page.getByRole('button', { name: 'Sign in as Demo Agent' }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Sign in as Demo Customer' }),
  ).toBeVisible();
});
