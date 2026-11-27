import AxeBuilder from '@axe-core/playwright';
import { test as browserTest } from '@playwright/test';
import { test, expect, guardNetwork } from './fixtures';

test('landing is accessible, fetches only rules and leads into planning', async ({
  page,
}, testInfo) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto('/');
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Choose a truck route with the weather ahead in view.',
    }),
  ).toBeVisible();
  await expect(page.getByText('Illustration — not live data')).toBeVisible();
  await expect(page.locator('.risk-rule-card')).toHaveCount(6);
  expect(requests.filter((url) => /\/api\//.test(url))).toEqual([
    expect.stringContaining('/api/v1/risk-rules'),
  ]);
  expect(requests.some((url) => /RouteMap-|maplibre/.test(url))).toBe(false);
  await page.getByRole('button', { name: 'How it works' }).click();
  await page.getByText('Enter trip', { exact: true }).click();
  await expect(
    page.getByText('Set your locations, departure, cargo and checkpoint spacing.'),
  ).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await page
      .locator('.illustrated-route')
      .first()
      .evaluate((el) => parseFloat(getComputedStyle(el).animationDuration)),
  ).toBeLessThan(0.001);
  const audit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations).toEqual([]);
  await testInfo.attach('landing.png', {
    body: await page.screenshot({ fullPage: true }),
    contentType: 'image/png',
  });
  await page.getByRole('link', { name: 'Plan a trip' }).click();
  await expect(page).toHaveURL(/#plan$/);
  await expect(
    page.getByRole('combobox', { name: 'Origin', exact: true }),
  ).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole('heading', {
      level: 1,
      name: 'Choose a truck route with the weather ahead in view.',
    }),
  ).toBeVisible();
});

browserTest(
  'rule failures are explicit and retry without loading routes',
  async ({ page, context }) => {
    const blocked = await guardNetwork(context);
    const runtimeErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => runtimeErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    let requests = 0;
    await page.route('**/api/v1/risk-rules', (route) => {
      requests++;
      return requests === 1
        ? route.fulfill({
            status: 503,
            json: { error: { code: 'UNAVAILABLE', message: 'Unavailable' } },
          })
        : route.continue();
    });
    await page.goto('/');
    await expect(page.getByText('Weather rules are unavailable.')).toBeVisible();
    await page.getByRole('button', { name: 'Retry weather rules' }).click();
    await expect(page.locator('.risk-rule-card')).toHaveCount(6);
    expect(requests).toBe(2);
    expect(runtimeErrors).toEqual([]);
    expect(blocked).toEqual([]);
    expect(consoleErrors).toEqual([expect.stringContaining('503')]);
  },
);
