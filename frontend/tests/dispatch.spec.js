import { test, expect } from '@playwright/test';

const primary = 'http://127.0.0.1:15001/api/jobs';
const temporary = 'http://127.0.0.1:15001/api/temporary/jobs';

async function jobs(request, endpoint) {
  const response = await request.get(endpoint);
  expect(response.ok()).toBe(true);
  return (await response.json()).jobs;
}

async function clearCompletedTestTask(request, endpoint, recipient) {
  // The clear endpoint removes every completed task. Only call it for our own job.
  await expect.poll(() => jobs(request, endpoint)).toMatchObject([
    { type: 'EMAIL', status: 'COMPLETED', payload: { to: recipient } },
  ]);
  expect((await request.post(endpoint + '/clear')).ok()).toBe(true);
  expect(await jobs(request, endpoint)).toEqual([]);
}

test('dispatch accepts a slow API response without submitting the email twice', async ({ page, request }) => {
  test.setTimeout(45000);
  const recipient = `slow-${Date.now()}@example.org`;
  let submissions = 0;
  await page.route('**/api/jobs', async route => {
    if (route.request().method() === 'POST') {
      submissions++;
      // Reproduce a cold start that exceeds the old ten-second request deadline.
      await new Promise(resolve => setTimeout(resolve, 11000));
    }
    await route.continue();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'New task' }).click();
  await page.getByLabel('Recipient').fill(recipient);
  await page.getByRole('button', { name: 'Dispatch task' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 22000 });
  await expect(page.locator('tbody tr').filter({ hasText: recipient })).toHaveCount(1);
  await clearCompletedTestTask(request, primary, recipient);
  expect(submissions).toBe(1);
});

test('Redis outage allows an explicit temporary dispatch without copying it to Redis', async ({ page, request }) => {
  const recipient = `temporary-${Date.now()}@example.org`;
  await page.route('**/api/jobs', route => route.fulfill({
    status: 503,
    json: { code: 'QUEUE_UNAVAILABLE', error: 'Redis is unavailable.' },
  }));
  await page.goto('/');
  await page.getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Recipient').fill(recipient);
  await dialog.getByLabel('Subject').fill('Outage test');
  const dispatch = dialog.getByRole('button', { name: 'Dispatch task' });
  await dispatch.click();
  await dialog.getByRole('button', { name: 'Use temporary queue' }).click();
  await expect(dialog.getByLabel('Recipient')).toHaveValue(recipient);
  await expect(dialog.getByLabel('Subject')).toHaveValue('Outage test');
  expect(await jobs(request, temporary)).toEqual([]);
  await dispatch.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText(/Temporary queue/).first()).toBeVisible();
  await expect(page.locator('tbody tr').filter({ hasText: recipient })).toHaveCount(1);
  await page.unroute('**/api/jobs');
  await page.getByRole('button', { name: 'Switch to Redis' }).click();
  await expect(page.getByText('No tasks yet')).toBeVisible();
  expect(await jobs(request, primary)).toEqual([]);
  await clearCompletedTestTask(request, temporary, recipient);
});

test('resubmitting an unchanged draft after a lost response does not duplicate it', async ({ page, request }) => {
  const recipient = `lost-${Date.now()}@example.org`;
  let dropped = false;
  await page.route('**/api/jobs', async route => {
    if (route.request().method() === 'POST' && !dropped) {
      dropped = true;
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      return route.abort();
    }
    await route.continue();
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'New task' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Recipient').fill(recipient);
  const submit = dialog.getByRole('button', { name: 'Dispatch task' });
  await submit.click();
  await expect(dialog.getByRole('alert')).toContainText('did not confirm');
  await submit.click();
  await expect(dialog).toHaveCount(0);
  await clearCompletedTestTask(request, primary, recipient);
});
