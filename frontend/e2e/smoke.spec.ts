import { test, expect, stylePath } from './fixtures';

test('production preview renders without external requests or overflow', async ({
  page,
}, testInfo) => {
  await page.goto('/#plan');
  await expect(
    page.getByRole('heading', { level: 1, name: 'Weather-aware truck routing' }),
  ).toBeVisible();
  await expect(page.getByRole('main')).toContainText('No trip has been analyzed.');
  await expect(page.getByRole('main')).toContainText('Where are you starting?');
  await expect(page.getByText('Development preview', { exact: true })).toHaveCount(0);
  expect(
    await page.getByRole('banner').evaluate((el) => el.getBoundingClientRect().height),
  ).toBe(56);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('preview.png'), fullPage: true });
});

test('browser reaches the real health endpoint through the same-origin proxy', async ({
  page,
}) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const response = await fetch('/api/v1/health');
    return {
      status: response.status,
      contentType: response.headers.get('content-type'),
      body: await response.json(),
    };
  });
  expect(result).toEqual({
    status: 200,
    contentType: 'application/json',
    body: { status: 'ok' },
  });
});

test('map style fixture is local and has no external resource references', async ({
  page,
}) => {
  await page.goto('/');
  const response = await page.evaluate(async (path) => {
    const result = await fetch(path);
    return { status: result.status, body: await result.json() };
  }, stylePath);
  expect(response.status).toBe(200);
  expect(response.body).toEqual({
    version: 8,
    name: 'Synthetic local empty style; no external map resources',
    sources: {},
    layers: [
      {
        id: 'background',
        type: 'background',
        paint: { 'background-color': '#eef3f7' },
      },
    ],
  });
});
