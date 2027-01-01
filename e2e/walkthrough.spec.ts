import { expect, test, type Page } from '@playwright/test';
import { resetMockApi } from './helpers';

test.beforeEach(async ({ request }) => {
  await resetMockApi(request);
});

async function clickThrough(page: Page) {
  await expect(page.getByRole('heading', { name: 'See how it feels' })).toBeVisible();
  await expect(page.locator('[data-waiting="conversation"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.locator('[data-waiting="conversation"]').scrollIntoViewIfNeeded();
  await page.getByRole('button', { name: 'I was charged twice for my invoice.' }).click();

  await expect(page.locator('[data-waiting="generate"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: 'Generate AI Draft' }).click();

  await expect(page.locator('[data-waiting="citation"]')).toBeVisible({
    timeout: 25_000,
  });
  await page.getByRole('button', { name: 'Citation 1' }).click();

  await expect(page.locator('[data-waiting="edit"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: 'Edit' }).click();

  await expect(page.locator('[data-waiting="approve"]')).toBeVisible({
    timeout: 20_000,
  });
  await page.getByRole('button', { name: 'Approve and send' }).click();

  await expect(page.locator('[data-beat="done"]')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.rw-payoff')).toHaveText(
    'Resolved in 40 seconds. A human approved every word.',
  );
  await expect(page.getByRole('link', { name: 'Try the live demo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Replay' })).toBeVisible();
}

test('interactive walkthrough clicks through five chapters on desktop', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await clickThrough(page);
});

test('interactive walkthrough clicks through five chapters on mobile', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await clickThrough(page);
});
