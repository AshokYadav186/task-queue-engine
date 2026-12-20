import { test, expect } from '@playwright/test';

const api = 'http://127.0.0.1:15001/api';
const tasks = api + '/jobs';
const list = async request => (await (await request.get(tasks)).json()).jobs;

test('dispatch all types, watch a failure, retry, filter and clear', async ({ page, request }, testInfo) => {
  test.setTimeout(90000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto('/');
  await expect(page.getByText('No tasks yet')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('empty.png') });
  const button = name => page.getByRole('button', { name, exact: true });
  const dispatch = async () => {
    await button('Dispatch task').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };

  await button('New task').click();
  await page.getByLabel('Recipient').fill('test@example.org');
  await page.getByLabel('Priority').selectOption('HIGH');
  await page.getByLabel('Simulate failure').check();
  await dispatch();
  await page.locator('.shortcuts').getByText('Resize image').click();
  await page.getByLabel('Width (px)').fill('400');
  await dispatch();
  await page.locator('.shortcuts').getByText('Generate report').click();
  await page.getByLabel('Format').selectOption('CSV');
  await dispatch();
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await expect.poll(async () => (await list(request)).find(j => j.type === 'EMAIL').status, {
    timeout: 20000, intervals: [250],
  }).toBe('RETRY_SCHEDULED');
  await expect(page.locator('.FAILED')).toBeVisible({ timeout: 25000 });
  await page.getByLabel('Activity period').selectOption('15');
  await expect(page.getByRole('img', { name: 'Submitted 3, Completed 2, Failed 1' })).toBeVisible();
  const jobs = await list(request);
  expect(jobs.find(job => job.type === 'IMAGE').payload).toMatchObject({ width: 400, height: 768 });
  expect(jobs.find(job => job.type === 'REPORT').payload.format).toBe('CSV');
  const failed = jobs.find(j => j.status === 'FAILED');
  expect(failed.errorLog).toHaveLength(3);
  expect(failed.priority).toBe('HIGH');
  expect((await (await request.get(api + '/metrics')).json()).metrics).toMatchObject({ completed: 2, dlq: 1, total: 3 });
  await page.screenshot({ path: testInfo.outputPath('overview.png'), fullPage: true });

  await page.getByRole('link', { name: /Dead letter/ }).click();
  await expect(page.getByRole('heading', { name: 'Dead letter queue' })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.locator('tbody tr').click();
  await expect(page.locator('.error-log')).toHaveCount(3);
  await button('Retry task').click();
  await expect(page.getByText('No failed tasks')).toBeVisible();
  await page.getByRole('link', { name: 'Tasks', exact: true }).click();
  await expect(page.locator('.COMPLETED')).toHaveCount(3, { timeout: 8000 });
  expect((await request.post(tasks + '/dlq/retry', { data: { jobId: failed.id } })).status()).toBe(409);
  await page.getByLabel('Search tasks').fill('test@example.org');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await page.getByLabel('Filter by status').selectOption('FAILED');
  await expect(page.getByText('No matching tasks')).toBeVisible();
  await button('Reset filters').click();
  await button('Clear completed').click();
  await button('Cancel').click();
  await expect(page.locator('tbody tr')).toHaveCount(3);
  await button('Clear completed').click();
  await page.getByRole('dialog').getByText('Clear completed', { exact: true }).click();
  await expect(page.getByText('No tasks yet')).toBeVisible();
  expect(await list(request)).toHaveLength(0);
  expect(errors).toEqual([]);
});

test('mobile navigation, paused refresh and recovery from connection errors', async ({ page, request }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.total strong')).toHaveText('0');
  await page.getByRole('switch').click();
  await request.post(tasks, { data: { type: 'REPORT' } });
  await page.waitForTimeout(2800);
  await expect(page.locator('.total strong')).toHaveText('0');
  await page.getByLabel('Refresh now').click();
  await expect(page.locator('.total strong')).toHaveText('1');
  await page.screenshot({ path: testInfo.outputPath('phone.png'), fullPage: true });
  for (const width of [320, 375, 412, 768, 900, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('link', { name: 'Completed 1' }).click();
  await expect(page.getByLabel('Filter by status')).toHaveValue('COMPLETED');
  await page.locator('tbody tr').click();
  await expect(page.getByText('Result', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.route('**/api/jobs', route => route.abort());
  await page.getByLabel('Refresh now').click();
  await expect(page.getByRole('alert')).toContainText('Queue unavailable');
  await page.unroute('**/api/jobs');
  await page.getByText('Try again').click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await request.post(tasks + '/clear');
});

test('only one concurrent retry can claim a failed job', async ({ request }) => {
  const response = await request.post(tasks, { data: { type: 'EMAIL', simulateFailure: true } });
  const { job } = await response.json();
  await expect.poll(async () => (await list(request)).find(j => j.id === job.id)?.status,
    { timeout: 18000 }).toBe('FAILED');
  const retry = () => request.post(tasks + '/dlq/retry', { data: { jobId: job.id } });
  const results = await Promise.all([retry(), retry()]);
  expect(results.map(r => r.status()).sort()).toEqual([200, 409]);
});
