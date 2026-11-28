import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { guardNetwork } from './fixtures';
import { fillTrip } from './planner';

test.use({ timezoneId: 'Asia/Dhaka' });

test('weather budget recovery explicitly changes intervals and preserves the trip', async ({
  page,
  context,
}, testInfo) => {
  const blocked = await guardNetwork(context);
  const runtimeErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (error) => runtimeErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  const requests: Record<string, unknown>[] = [];
  await page.route('http://127.0.0.1:4173/api/v1/route-analyses', async (route) => {
    const trip = route.request().postDataJSON() as Record<string, unknown>;
    requests.push(trip);
    if (trip.checkpoint_interval_miles === 50) {
      await route.continue();
      return;
    }
    await route.fulfill({
      status: 422,
      json: {
        error: {
          code: 'WEATHER_BUDGET_EXCEEDED',
          message:
            'Choose a larger interval or shorter trip to fit the weather budget.',
        },
        request_id: `synthetic-budget-${trip.checkpoint_interval_miles}`,
      },
    });
  });
  await page.goto('/#plan');
  await fillTrip(page, { cargo: '40000', interval: '10' });
  await page.getByRole('button', { name: 'Analyze routes', exact: true }).click();
  const error = page.getByRole('alert');
  await expect(error).toContainText('Request ID: synthetic-budget-10');
  await expect(page.getByRole('region', { name: 'Trip summary' })).toContainText(
    'every 10 mi',
  );
  await expect(error.getByRole('button', { name: 'Retry with 25 mi' })).toBeVisible();
  await expect(error.getByRole('button', { name: 'Retry with 50 mi' })).toBeVisible();
  expect(requests).toHaveLength(1);
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
  for (const button of await error.getByRole('button').all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await testInfo.attach('weather-budget-recovery.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
  await error.getByRole('button', { name: 'Retry with 25 mi' }).focus();
  await page.keyboard.press('Enter');
  await expect(error).toContainText('Request ID: synthetic-budget-25');
  await expect(error.getByRole('button', { name: 'Retry with 25 mi' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Trip summary' })).toContainText(
    'every 25 mi',
  );
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual({ ...requests[0], checkpoint_interval_miles: 25 });
  await error.getByRole('button', { name: 'Retry with 50 mi' }).click();
  await expect(page.locator('.results-screen')).toHaveAttribute(
    'data-pending',
    'false',
  );
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Trip summary' })).toContainText(
    'every 50 mi',
  );
  await expect(
    page.getByText('Out of date — analyze again.', { exact: true }),
  ).toHaveCount(0);
  expect(requests).toHaveLength(3);
  expect(requests[2]).toEqual({ ...requests[0], checkpoint_interval_miles: 50 });
  await page.getByRole('button', { name: 'Edit trip', exact: true }).click();
  await expect(page.getByText('Every 50 mi', { exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Trip planner' })).toContainText(
    '40,000 lb',
  );
  expect(requests).toHaveLength(3);
  expect(blocked).toEqual([]);
  expect(runtimeErrors).toEqual([]);
  expect(consoleErrors).toEqual([
    expect.stringContaining('422'),
    expect.stringContaining('422'),
  ]);
});
