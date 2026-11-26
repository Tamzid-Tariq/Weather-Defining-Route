import { test, expect } from './fixtures';

test('assesses ETA weather, shows canonical risk distances and renders every route with WebGL', async ({
  page,
  context,
}, testInfo) => {
  // Separate browser clients behind the local test proxy have distinct example IPs.
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For':
      testInfo.project.name === 'desktop' ? '192.0.2.20' : '192.0.2.21',
  });
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Origin' }).fill('Chi');
  await page.getByRole('option', { name: 'Chicago, IL, USA' }).click();
  await page.getByRole('combobox', { name: 'Destination' }).fill('Det');
  await page.getByRole('option', { name: 'Detroit, MI, USA' }).click();
  await page.getByLabel('Cargo weight (lb)').fill('0');
  const pending = page.waitForResponse((response) =>
    response.url().endsWith('/api/v1/route-analyses'),
  );
  await page.getByRole('button', { name: 'Analyze routes', exact: true }).click();
  const response = await pending;
  expect(response.status()).toBe(200);
  const data = await response.json();
  expect(data.heatmap.offset_hours).toEqual(
    Array.from({ length: 49 }, (_, hour) => hour),
  );
  expect(data.recommendation.status).toBe('recommended');
  await expect(
    page.getByRole('heading', { name: 'Weather recommendation' }),
  ).toBeVisible();
  await expect(
    page.getByText(/Mock mode · Fictional sample routes · Weather at checkpoint ETAs/),
  ).toBeVisible();
  const canvas = page
    .getByRole('region', { name: 'All route alternatives on a map' })
    .locator('canvas');
  await expect(canvas).toHaveAttribute('data-route-count', '3');
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '3');
  await expect(canvas).toHaveAttribute('data-rendered-endpoint-count', '2');
  await expect(canvas).toHaveAttribute('data-selected-route', 'route-0');
  await page.getByRole('button', { name: /Route B/ }).click();
  await expect(canvas).toHaveAttribute('data-selected-route', 'route-1');
  const checkpointTable = page.getByRole('table', { name: /checkpoint ETAs/ });
  await expect(checkpointTable).toContainText('Wind mph');
  await expect(checkpointTable).toContainText('Rain in/hr');
  await expect(checkpointTable).toContainText('Risk');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath('assessment-map.png'),
    fullPage: true,
  });
});
