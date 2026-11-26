import { test, expect } from './fixtures';
import fixture from '../../contracts/route-analysis.json' with { type: 'json' };

test('renders 200 forecast areas, inspects a checkpoint and explores all 49 hours without API calls or reranking', async ({
  page,
  context,
}, testInfo) => {
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For':
      testInfo.project.name === 'desktop' ? '192.0.2.30' : '192.0.2.31',
  });
  const data = structuredClone(fixture);
  data.heatmap.cells = Array.from({ length: 200 }, (_, index) => {
    const x = index % 20,
      y = Math.floor(index / 20);
    const left = -90 + x * 0.5,
      bottom = 40 + y * 0.4;
    return {
      id: `perf-cell-${index}`,
      center: [left + 0.25, bottom + 0.2],
      geometry: {
        type: 'Polygon',
        coordinates: [
          [
            [left, bottom],
            [left + 0.5, bottom],
            [left + 0.5, bottom + 0.4],
            [left, bottom + 0.4],
            [left, bottom],
          ],
        ],
      },
    };
  });
  const codes = ['low', 'moderate', 'high', 'severe', 'no_travel', 'unknown'];
  data.heatmap.risk_grid = Array.from({ length: 49 }, (_, hour) =>
    data.heatmap.cells.map((_, index) => codes[(hour + index) % 6]),
  );
  await page.route('http://127.0.0.1:4173/api/v1/route-analyses', (route) =>
    route.fulfill({ json: data }),
  );
  let analyses = 0;
  page.on('request', (request) => {
    if (request.url().includes('/api/v1/route-analyses')) analyses++;
  });
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Origin' }).fill('Chi');
  await page.getByRole('option', { name: 'Chicago, IL, USA' }).click();
  await page.getByRole('combobox', { name: 'Destination' }).fill('Det');
  await page.getByRole('option', { name: 'Detroit, MI, USA' }).click();
  await page.getByLabel('Cargo weight (lb)').fill('0');
  await page.getByRole('button', { name: 'Analyze routes', exact: true }).click();
  const map = page.getByRole('region', { name: 'All route alternatives on a map' });
  const canvas = map.locator('canvas');
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '3');
  await expect
    .poll(async () =>
      Number(await canvas.getAttribute('data-rendered-checkpoint-count')),
    )
    .toBeGreaterThan(0);
  const renderedPoint = await canvas.evaluate((element) =>
    (
      JSON.parse(element.dataset.renderedCheckpoints ?? '[]') as {
        index: number;
        x: number;
        y: number;
      }[]
    ).find((point) => point.index === 1),
  );
  expect(renderedPoint).toBeDefined();
  await canvas.click({ position: { x: renderedPoint!.x, y: renderedPoint!.y } });
  await expect(page.locator('.maplibregl-popup')).toContainText('Checkpoint 1');
  await expect(page.locator('.maplibregl-popup')).toContainText('ETA:');
  await page
    .locator('.maplibregl-popup')
    .getByRole('button', { name: 'Close checkpoint details' })
    .click();
  const recommendation = page.getByRole('region', {
    name: 'Weather recommendation and risk distances',
  });
  const before = await recommendation.innerText();
  await page.getByRole('button', { name: 'Forecast heatmap', exact: true }).click();
  await expect
    .poll(async () => Number(await canvas.getAttribute('data-rendered-cell-count')))
    .toBeGreaterThan(0);
  const sources = {
    trip: await canvas.getAttribute('data-trip-source-updates'),
    grid: await canvas.getAttribute('data-forecast-source-updates'),
  };
  const timings: number[] = [];
  const slider = page.getByRole('slider', { name: 'Forecast hours after departure' });
  for (let hour = 0; hour < 49; hour++) {
    await slider.press(hour === 0 ? 'Home' : 'ArrowRight');
    await expect(canvas).toHaveAttribute('data-forecast-hour', String(hour));
    await expect
      .poll(async () =>
        JSON.parse((await canvas.getAttribute('data-forecast-state-levels')) ?? '[]'),
      )
      .toEqual(data.heatmap.risk_grid[hour]);
    if (hour > 0)
      timings.push(Number(await canvas.getAttribute('data-forecast-timing-ms')));
  }
  await expect(slider).toHaveValue('48');
  await expect(slider).toHaveAttribute('aria-valuetext', /\+48 hours/);
  await expect(recommendation).toHaveText(before, { useInnerText: true });
  expect(analyses).toBe(1);
  expect(await canvas.getAttribute('data-trip-source-updates')).toBe(sources.trip);
  expect(await canvas.getAttribute('data-forecast-source-updates')).toBe(sources.grid);
  const sorted = timings.toSorted((a, b) => a - b);
  const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1];
  expect(p95).toBeLessThan(100);
  await testInfo.attach('forecast-performance.json', {
    body: JSON.stringify({
      browser: 'pinned Chromium headless',
      viewport: testInfo.project.name,
      cells: 200,
      samples: timings.length,
      method:
        'input store timestamp to requestAnimationFrame native setFeatureState completion',
      p95_ms: p95,
    }),
    contentType: 'application/json',
  });
  await page.screenshot({
    path: testInfo.outputPath('forecast-48.png'),
    fullPage: true,
  });
  await page.getByRole('button', { name: 'Trip risk (at ETA)', exact: true }).click();
  await expect(slider).toHaveCount(0);
  await page.getByRole('button', { name: 'Forecast heatmap', exact: true }).click();
  await expect(slider).toHaveValue('48');
  await slider.press('Home');
  await expect(slider).toHaveValue('0');
  await slider.press('PageUp');
  await expect(slider).toHaveValue('6');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});
