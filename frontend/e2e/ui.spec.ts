import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';
import fixture from '../../contracts/route-analysis.json' with { type: 'json' };

async function audit(
  page: import('@playwright/test').Page,
  name: string,
  testInfo: import('@playwright/test').TestInfo,
) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  await testInfo.attach(`axe-${name}.json`, {
    body: JSON.stringify(result),
    contentType: 'application/json',
  });
  expect(result.violations, `${name}: axe WCAG A/AA violations`).toEqual([]);
}

test('responsive panel controls and API-backed threshold dialog remain keyboard accessible', async ({
  page,
}, testInfo) => {
  let rulesRequests = 0;
  page.on('request', (request) => {
    if (request.url().includes('/risk-rules')) rulesRequests++;
  });
  await page.goto('/');
  expect(rulesRequests).toBe(0);
  await audit(page, 'form', testInfo);
  if (testInfo.project.name === 'mobile') {
    const map = await page
      .getByRole('region', { name: 'Trip map workspace' })
      .boundingBox();
    const panel = page.getByRole('complementary', {
      name: 'Trip planning and results',
    });
    const sheet = await panel.boundingBox();
    expect(map!.y).toBeLessThan(sheet!.y);
    for (const value of ['Peek', 'Full', 'Half']) {
      await page.getByRole('button', { name: value, exact: true }).click();
      await expect(panel).toHaveAttribute('data-snap', value.toLowerCase());
    }
    await page.getByRole('button', { name: 'Resize trip panel' }).focus();
    await page.keyboard.press('ArrowUp');
    await expect(panel).toHaveAttribute('data-snap', 'full');
  }
  await page.setViewportSize({ width: 820, height: 900 });
  await page.getByRole('button', { name: 'Collapse trip panel' }).click();
  await expect(page.locator('#trip-panel-content')).toBeHidden();
  await page.getByRole('button', { name: 'Open trip panel' }).click();
  await expect(page.locator('#trip-panel-content')).toBeVisible();
  await page.getByRole('button', { name: 'How risk is calculated' }).click();
  const dialog = page.getByRole('dialog', { name: 'How risk is calculated' });
  await expect(dialog.getByRole('table')).toHaveCount(3);
  await expect(dialog).toContainText('LR-3');
  expect(rulesRequests).toBe(1);
  await audit(page, 'threshold-dialog', testInfo);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole('button', { name: 'How risk is calculated' }),
  ).toBeFocused();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
  await testInfo.attach('responsive-panel.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
});

test('results pass axe and native map context loss preserves forecasts and recovers on retry', async ({
  page,
  context,
}, testInfo) => {
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For':
      testInfo.project.name === 'desktop' ? '192.0.2.60' : '192.0.2.61',
  });
  await page.route('http://127.0.0.1:4173/api/v1/route-analyses', (route) =>
    route.fulfill({ json: fixture }),
  );
  await page.goto('/');
  await page.getByRole('combobox', { name: 'Origin' }).fill('Chi');
  await page.getByRole('option', { name: 'Chicago, IL, USA' }).click();
  await page.getByRole('combobox', { name: 'Destination' }).fill('Det');
  await page.getByRole('option', { name: 'Detroit, MI, USA' }).click();
  await page.getByLabel('Cargo weight (lb)').fill('0');
  await page.getByRole('button', { name: 'Analyze routes', exact: true }).click();
  const canvas = page
    .getByRole('region', { name: 'All route alternatives on a map' })
    .locator('canvas');
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '3');
  const zoomButton = page.getByRole('button', { name: 'Zoom in', exact: true });
  const zoomBox = await zoomButton.boundingBox();
  expect(zoomBox!.width).toBeGreaterThanOrEqual(44);
  expect(zoomBox!.height).toBeGreaterThanOrEqual(44);
  await expect(
    page.getByRole('heading', { name: 'Weather recommendation' }),
  ).toBeFocused();
  await audit(page, 'results', testInfo);
  await canvas.evaluate((element) =>
    element.dispatchEvent(new Event('webglcontextlost', { cancelable: true })),
  );
  await expect(page.getByRole('button', { name: 'Retry map' })).toBeVisible();
  await expect(
    page.getByRole('slider', { name: 'Forecast hours after departure' }),
  ).toBeVisible();
  await page.getByRole('slider').focus();
  await page.keyboard.press('End');
  await expect(page.getByRole('slider')).toHaveValue('48');
  await page.getByRole('button', { name: 'Retry map' }).click();
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '3');
  await expect(page.getByRole('button', { name: 'Retry map' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Forecast heatmap', exact: true }).click();
  await expect(page.getByRole('slider')).toHaveValue('48');
  await audit(page, 'forecast', testInfo);
  if (testInfo.project.name === 'mobile') {
    const sliderBox = await page.getByRole('slider').boundingBox();
    const panelBox = await page
      .getByRole('complementary', { name: 'Trip planning and results' })
      .boundingBox();
    const mapBox = await canvas.boundingBox();
    expect(mapBox!.y + mapBox!.height).toBeLessThanOrEqual(sliderBox!.y);
    expect(sliderBox!.y + sliderBox!.height).toBeLessThanOrEqual(panelBox!.y);
  }
  await testInfo.attach('accessible-results.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
});
