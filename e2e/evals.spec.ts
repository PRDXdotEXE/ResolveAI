import { expect, test } from '@playwright/test';
import { loginAsDemoAgent, resetMockApi, uniqueLabel } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetMockApi(request);
});

test('agent can view golden cases, manage a custom case, and inspect a run', async ({
  page,
}) => {
  await loginAsDemoAgent(page);
  await page.getByRole('link', { name: 'Evaluations' }).click();
  await expect(page).toHaveURL(/\/evals$/);
  await expect(page.getByRole('heading', { name: 'Evaluations' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Learning replay' })).toBeVisible();
  await expect(page.getByText('Offline demo run')).toBeVisible();
  await expect(
    page.getByText('Agents would edit 50% less with learning'),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Golden cases' })).toBeVisible();
  await expect(page.getByText('Refund window and unused item')).toBeVisible();
  await expect(page.getByText('Out of scope weather question')).toBeVisible();

  const caseName = uniqueLabel('E2E custom case');
  await page.getByPlaceholder('Case name').fill(caseName);
  await page
    .getByPlaceholder('Customer question')
    .fill('Can I return an unused item within 14 days if I have the order number?');
  await page
    .getByPlaceholder('Expected document title (optional)')
    .fill('Refund Policy');
  await page.getByRole('button', { name: 'Add golden case' }).click();
  await expect(page.getByRole('heading', { name: caseName })).toBeVisible();

  const customCase = page.locator('article').filter({ hasText: caseName });
  await customCase.getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('heading', { name: caseName })).toHaveCount(0);
  await expect(page.getByText('Refund window and unused item')).toBeVisible();

  await page.getByRole('button', { name: 'Run Evaluations' }).click();
  await expect(page.getByRole('heading', { name: 'Run history' })).toBeVisible();
  await expect(page.getByText('COMPLETED').first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: 'Per-case breakdown' })).toBeVisible();
  await expect(
    page.getByRole('cell', { name: 'Refund window and unused item' }),
  ).toBeVisible();
  await page.getByRole('cell', { name: 'Refund window and unused item' }).click();
  await expect(page.getByText('Judge reasoning')).toBeVisible();
});
