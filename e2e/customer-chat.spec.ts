import { expect, test } from '@playwright/test';
import { loginAsDemoCustomer, resetMockApi, uniqueLabel } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetMockApi(request);
});

test('demo customer can sign in, open chat, and send a message', async ({ page }) => {
  await loginAsDemoCustomer(page);

  await expect(
    page.getByRole('button', { name: /Billing question about last invoice/ }),
  ).toBeVisible();
  await expect(
    page.getByText('Hi, I was charged twice for my last invoice. Can you help?'),
  ).toBeVisible();

  const body = uniqueLabel('E2E customer message');
  await page.getByPlaceholder('Write a message…').fill(body);
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('section').getByText(body)).toBeVisible();
});
