import { expect, test } from '@playwright/test';
import { loginAsDemoAgent, resetMockApi } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetMockApi(request);
});

test('demo agent can open the Learning dashboard', async ({ page }) => {
  await loginAsDemoAgent(page);
  await page.getByRole('link', { name: 'Learning' }).click();
  await expect(page).toHaveURL(/\/learning$/);
  await expect(page.getByRole('heading', { name: 'Learning' })).toBeVisible();
  await expect(page.getByText('Approval rate')).toBeVisible();
  await expect(page.getByText('Before and after')).toBeVisible();
  await expect(
    page.getByText('Compare invoice IDs before refusing a duplicate-charge claim.', {
      exact: true,
    }),
  ).toBeVisible();
});
