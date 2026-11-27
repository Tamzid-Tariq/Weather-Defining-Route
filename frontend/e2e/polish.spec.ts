import { openDetails } from './planner';
import { fillTrip } from './planner';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';
import fixture from '../../contracts/route-analysis.json' with { type: 'json' };

test('polished shell, data badges and floating forecast remain accessible without slider requests', async ({
  page,
  context,
}, testInfo) => {
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For':
      testInfo.project.name === 'desktop' ? '192.0.2.150' : '192.0.2.151',
  });
  await page.route('**/api/v1/route-analyses', (route) =>
    route.fulfill({ json: fixture }),
  );
  await page.goto('/#plan');
  const viewport = page.viewportSize()!;
  expect(
    await page.getByRole('banner').evaluate((el) => el.getBoundingClientRect().height),
  ).toBe(56);
  expect(
    await page
      .locator('.app-shell')
      .evaluate((el) => el.getBoundingClientRect().height),
  ).toBe(viewport.height);
  await expect(page.getByText('Development preview', { exact: true })).toHaveCount(0);
  await expect(
    page.getByText('Plan with the forecast in view.', { exact: true }),
  ).toHaveCount(0);
  const rules = page.getByRole('button', { name: 'How risk is calculated' });
  const rulesBox = (await rules.boundingBox())!;
  expect(rulesBox.height).toBeGreaterThanOrEqual(44);
  expect(rulesBox.width).toBeGreaterThanOrEqual(44);
  await fillTrip(page);
  await page.getByRole('button', { name: 'Analyze routes', exact: true }).click();
  const fullMapBox = await page
    .getByRole('region', { name: 'Trip map workspace' })
    .boundingBox();
  expect(fullMapBox!.width).toBe(viewport.width);
  expect(fullMapBox!.x).toBe(0);
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '3');
  await expect(canvas).toHaveAttribute(
    'data-selected-route',
    fixture.recommendation.route_id,
  );
  await openDetails(page);
  await expect(page.getByText('Fastest', { exact: true })).toHaveCount(1);
  await expect(page.getByRole('contentinfo').locator('p')).toHaveCount(1);
  await expect(page.getByRole('contentinfo').getByRole('link')).toHaveCount(4);
  for (const article of await page.getByRole('article').all()) {
    const box = await article.boundingBox();
    expect(box!.width).toBeGreaterThan(250);
    for (const amount of await article.locator('.risk-chip dd').allTextContents())
      expect(parseFloat(amount)).toBeGreaterThan(0);
  }
  await page.getByRole('button', { name: 'Forecast heatmap', exact: true }).click();
  const controls = page.getByRole('region', { name: 'Corridor forecast controls' });
  const map = page.getByRole('region', { name: 'All route alternatives on a map' });
  const controlBox = (await controls.boundingBox())!;
  const mapBox = (await map.boundingBox())!;
  expect(controlBox.x).toBeGreaterThan(mapBox.x);
  expect(controlBox.y + controlBox.height).toBeLessThan(mapBox.y + mapBox.height);
  expect(await controls.evaluate((el) => getComputedStyle(el).position)).toBe(
    'absolute',
  );
  expect(
    await controls.locator('details').evaluate((el) => el.hasAttribute('open')),
  ).toBe(false);
  for (const count of await controls.locator('dd').allTextContents())
    expect(parseInt(count, 10)).toBeGreaterThan(0);
  await expect(canvas).toHaveAttribute('data-forecast-hour', '0');
  await page.waitForTimeout(200);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  const slider = page.getByRole('slider', { name: 'Forecast hours after departure' });
  await slider.press('End');
  await expect(canvas).toHaveAttribute('data-forecast-hour', '48');
  await slider.press('Home');
  await expect(canvas).toHaveAttribute('data-forecast-hour', '0');
  await page.waitForTimeout(200);
  expect(requests, 'Slider causes zero HTTP requests, including map resources').toEqual(
    [],
  );
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  await testInfo.attach('polish-axe.json', {
    body: JSON.stringify(axe),
    contentType: 'application/json',
  });
  expect(axe.violations).toEqual([]);
  // Check every rendered risk tint, including chips outside the scroll viewport.
  const contrast = await page.locator('.risk-chip').evaluateAll((elements) => {
    const luminance = (rgb: number[]) =>
      rgb
        .map((n) => n / 255)
        .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
        .reduce((total, n, i) => total + n * [0.2126, 0.7152, 0.0722][i], 0);
    return elements.map((el) => {
      const style = getComputedStyle(el);
      const channels = (value: string) => value.match(/[\d.]+/g)!.map(Number);
      const fg = channels(style.color),
        bg = channels(style.backgroundColor);
      const alpha = bg[3] ?? 1;
      const blended = bg.slice(0, 3).map((n) => n * alpha + 255 * (1 - alpha));
      const a = luminance(fg.slice(0, 3)),
        b = luminance(blended);
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
  });
  for (const ratio of contrast)
    expect(ratio, 'Risk badge contrast >= 4.5:1').toBeGreaterThanOrEqual(4.5);
  await testInfo.attach('polish-contrast.json', {
    body: JSON.stringify(contrast),
    contentType: 'application/json',
  });
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <= innerWidth &&
        document.documentElement.scrollHeight <= innerHeight,
    ),
  ).toBe(true);
  await testInfo.attach('polish-forecast.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
});
