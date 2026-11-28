import { openDetails } from './planner';
import { continueStep, editTrip } from './planner';
import { test, expect } from './fixtures';

test('real mock backend returns three routes, selected checkpoints and cumulative ETAs', async ({
  page,
}, testInfo) => {
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') posts.push(request.url());
  });
  await page.goto('/#plan');
  const origin = page.getByRole('combobox', { name: 'Origin' });
  const destination = page.getByRole('combobox', { name: 'Destination' });
  await origin.fill('Chi');
  await expect(page.getByRole('option', { name: 'Chicago, IL, USA' })).toBeVisible();
  await origin.press('ArrowDown');
  await origin.press('Enter');
  await continueStep(page);
  await destination.fill('Det');
  await page.getByRole('option', { name: 'Detroit, MI, USA' }).click();
  await continueStep(page);
  await continueStep(page);
  await page.getByLabel('Cargo weight (lb)').fill('35000');
  await continueStep(page);
  await page.getByRole('radio', { name: '50 mi' }).check();
  await continueStep(page);
  const result = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/route-previews'),
  );
  await page.getByRole('button', { name: 'Preview routes & ETAs' }).click();
  const response = await result;
  expect(response.status()).toBe(200);
  const data = await response.json();
  expect(data.request.checkpoint_interval_miles).toBe(50);
  expect(data.request.origin.coordinates).toEqual([-87.6298, 41.8781]);
  expect(data.request.load_weight_lb).toBe(35000);
  expect(data.routes).toHaveLength(3);
  await expect(
    page.getByText('Mock mode · Fictional sample routes · No weather assessment'),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /Route A/ })).toBeVisible();
  await page.getByRole('button', { name: /Route B/ }).click();
  await openDetails(page);
  await expect(page.getByRole('table')).toContainText('Route B checkpoint ETAs');
  const route = data.routes[1];
  route.checkpoints
    .slice(0, -1)
    .forEach((point: { distance_miles: number }, index: number) => {
      expect(Math.abs(point.distance_miles - index * 50)).toBeLessThanOrEqual(1e-6);
    });
  expect(route.checkpoints.at(-1).eta).toBe(route.arrival_time);
  await expect(page.getByRole('table')).toContainText('Origin');
  await expect(page.getByRole('table')).toContainText('Destination');
  await expect(page.getByText(/Calculated from provider/)).toContainText(
    'provider cumulative travel times',
  );
  await editTrip(page, 'Checkpoint interval');
  await page.getByRole('radio', { name: '10 mi' }).check();
  await continueStep(page);
  await expect(page.getByText(/Out of date/)).toBeVisible();
  expect(posts).toHaveLength(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('route-preview.png'),
    fullPage: true,
  });
});
