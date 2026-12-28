import { expect, test } from '@playwright/test';
import {
  LIVE_E2E,
  MOCK_API_URL,
  loginAsDemoAgent,
  resetMockApi,
  uniqueLabel,
} from './helpers';

test.beforeEach(async ({ request }) => {
  await resetMockApi(request);
});

test('demo agent can filter, inspect, review a draft, and reply', async ({ page }) => {
  await loginAsDemoAgent(page);

  await expect(
    page.getByRole('button', { name: /Billing question about last invoice/ }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: /Resolved shipping follow-up/ }),
  ).toHaveCount(0);

  await page.getByRole('button', { name: 'Resolved', exact: true }).click();
  if (LIVE_E2E) {
    await expect(
      page.getByRole('button', { name: /Billing question about last invoice/ }),
    ).toHaveCount(0);
  } else {
    await expect(
      page.getByRole('button', { name: /Resolved shipping follow-up/ }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Billing question about last invoice/ }),
    ).toHaveCount(0);
  }

  await page.getByRole('button', { name: 'Open', exact: true }).click();
  await page
    .getByRole('button', { name: /Billing question about last invoice/ })
    .click();
  await expect(
    page.getByText('Hi, I was charged twice for my last invoice. Can you help?'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Generate AI Draft' }).click();
  await expect(page.getByText('PENDING', { exact: true })).toBeVisible();
  await expect(page.getByText(/% confidence/)).toBeVisible();
  await expect(page.getByText(/cited KB sources/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Approve', exact: true }),
  ).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Edit', exact: true })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Reject', exact: true })).toBeEnabled();

  if (!LIVE_E2E) {
    await expect(
      page.getByText('Account & Billing Support').first(),
    ).toBeVisible();
  }

  await page.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByText('APPROVED', { exact: true })).toBeVisible();

  const reply = uniqueLabel('E2E agent reply');
  await page.getByPlaceholder('Write a manual reply…').fill(reply);
  await page.getByRole('button', { name: 'Reply' }).click();
  await expect(page.locator('section').getByText(reply)).toBeVisible();
});

test('a new customer message marks a pending draft stale', async ({
  page,
  request,
}) => {
  test.skip(LIVE_E2E, 'Stale-draft injection uses the mock API resettable store');

  await loginAsDemoAgent(page);
  await page
    .getByRole('button', { name: /Billing question about last invoice/ })
    .click();
  await page.getByRole('button', { name: 'Generate AI Draft' }).click();
  await expect(page.getByText('PENDING', { exact: true })).toBeVisible();

  const login = await request.post(`${MOCK_API_URL}/api/auth/demo`, {
    data: { role: 'CUSTOMER' },
  });
  expect(login.ok()).toBeTruthy();
  const session = (await login.json()) as { token: string };
  const sent = await request.post(
    `${MOCK_API_URL}/api/conversations/seed-conversation-billing/messages`,
    {
      headers: { Authorization: `Bearer ${session.token}` },
      data: {
        body: uniqueLabel('Customer follow-up'),
        clientMessageId: uniqueLabel('client'),
      },
    },
  );
  expect(sent.ok()).toBeTruthy();

  await expect(page.getByText('Stale draft')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Approve', exact: true }),
  ).toBeDisabled();
});
