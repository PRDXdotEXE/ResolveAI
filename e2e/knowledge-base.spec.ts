import { expect, test } from '@playwright/test';
import { loginAsDemoAgent, resetMockApi, uniqueLabel } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetMockApi(request);
});

test('agent can list, add, and delete a knowledge-base document', async ({ page }) => {
  await loginAsDemoAgent(page);
  await page.getByRole('link', { name: 'Knowledge Base' }).click();
  await expect(page).toHaveURL(/\/knowledge/);

  await expect(page.getByText('Refund Policy')).toBeVisible();
  await expect(page.getByText('Shipping & Delivery')).toBeVisible();
  await expect(page.getByText('Account & Billing Support')).toBeVisible();

  const title = uniqueLabel('E2E policy');
  await page.getByPlaceholder('Document title').fill(title);
  await page
    .getByPlaceholder('Policy text the AI can cite')
    .fill('Temporary policy used by the Playwright knowledge-base flow.');
  await page.getByRole('button', { name: 'Add Document' }).click();
  await expect(page.getByText(title)).toBeVisible();

  const created = page.locator('li').filter({ hasText: title });
  await created.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText(title)).toHaveCount(0);
  await expect(page.getByText('Refund Policy')).toBeVisible();
});
