import { expect, test } from '@playwright/test';
import { LIVE_E2E, loginAsDemoAgent, resetMockApi } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetMockApi(request);
});

test('demo agent and customer can switch roles on the same conversation', async ({
  page,
}) => {
  await loginAsDemoAgent(page);
  await expect(page.getByText('The free-tier API may be waking')).toHaveCount(0);

  const threadButton = LIVE_E2E
    ? page.getByRole('button', { name: /Demo billing learning thread/ }).first()
    : page.getByRole('button', { name: /Billing question about last invoice/ });
  await expect(threadButton).toBeVisible();
  await threadButton.click();
  const subject = await page.locator('section h2').first().innerText();
  await expect(page.getByRole('button', { name: 'View as Customer' })).toBeVisible();

  await page.getByRole('button', { name: 'View as Customer' }).click();
  await expect(page).toHaveURL(/\/chat\?conversation=/);
  await expect(page.getByRole('heading', { name: 'Your conversations' })).toBeVisible();
  await expect(page.locator('header').getByText('Casey Customer')).toBeVisible();
  await expect(page.locator('section h2').first()).toHaveText(subject);
  await expect(page.getByText('Alex Agent')).toHaveCount(0);
  await expect(page).not.toHaveURL(/\/login/);

  await page.getByRole('button', { name: 'View as Agent' }).click();
  await expect(page).toHaveURL(/\/inbox\?conversation=/);
  await expect(page.getByRole('heading', { name: 'Inbox' })).toBeVisible();
  await expect(page.locator('aside').getByText('Alex Agent')).toBeVisible();
  await expect(page.locator('section h2').first()).toHaveText(subject);
  await expect(page.locator('header').getByText('Casey Customer')).toHaveCount(0);
  await expect(page).not.toHaveURL(/\/login/);
});

test('registered accounts do not see the demo role switch', async ({ page }) => {
  test.skip(LIVE_E2E, 'Live register uses the real API password rules.');
  const email = `reviewer-${Date.now()}@example.com`;
  await page.goto('/register');
  await page.getByRole('button', { name: 'Register' }).click();
  await page.getByLabel('Name').fill('Riley Reviewer');
  await page.getByLabel('Email').fill(email);
  await page.locator('input[type="password"]').fill('ResolveAI-demo-1');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/chat(?:\?|$)/);
  await expect(page.getByText('Riley Reviewer')).toBeVisible();
  await expect(page.getByRole('button', { name: 'View as Agent' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'View as Customer' })).toHaveCount(0);
});
