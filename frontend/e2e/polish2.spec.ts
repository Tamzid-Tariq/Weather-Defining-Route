import { openDetails } from './planner';
import { fillTrip } from './planner';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';
import fixture from '../../contracts/route-analysis.json' with { type: 'json' };

test('pass-two presentation preserves accessible data and offline forecast interaction', async ({
  page,
  context,
}, testInfo) => {
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For':
      testInfo.project.name === 'desktop' ? '192.0.2.170' : '192.0.2.171',
  });
  await page.route('**/api/v1/route-analyses', (route) =>
    route.fulfill({ json: fixture }),
  );
  await page.goto('/#plan');
  const help = page.getByRole('button', { name: 'How risk is calculated' });
  await help.focus();
  await expect(page.getByRole('tooltip')).toBeVisible();
  expect(await help.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe(
    'none',
  );
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toBeHidden();
  await fillTrip(page);
  await page.getByRole('button', { name: 'Analyze routes', exact: true }).click();
  await openDetails(page);
  await expect(
    page.getByRole('heading', { name: 'Route analysis', exact: true }),
  ).toBeVisible();
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '3');
  const recommended = page.locator('article[data-recommended="true"]');
  expect(await recommended.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe(
    '2px',
  );
  await expect(page.locator('.recommendation-banner p')).toHaveCount(2);
  await expect(page.locator('.travel-comparison')).toContainText(/h \d+ m vs Route/);
  await expect(page.locator('.route-identity')).toHaveText(['A', 'B', 'C']);
  const table = page.getByRole('region', { name: 'Checkpoint distances and ETAs' });
  expect(
    await table.locator('thead').evaluate((el) => getComputedStyle(el).position),
  ).toBe('sticky');
  await page.getByRole('button', { name: 'Forecast heatmap', exact: true }).click();
  const controls = page.getByRole('region', { name: 'Corridor forecast controls' });
  const legend = controls.getByLabel('Forecast risk counts');
  const toggle = controls.getByRole('button', {
    name: /^(Show|Hide) forecast legend$/,
  });
  const mobile = page.viewportSize()!.width < 640;
  await expect(
    controls.getByRole('list', { name: 'Weather risk legend' }),
  ).toBeVisible();
  await expect(legend).toBeHidden();
  await toggle.focus();
  await toggle.press('Enter');
  await expect(legend).toBeVisible();
  expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.waitForTimeout(200);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  const slider = controls.getByRole('slider');
  await slider.press('End');
  await expect(canvas).toHaveAttribute('data-forecast-hour', '48');
  await slider.press('Home');
  await expect(canvas).toHaveAttribute('data-forecast-hour', '0');
  await toggle.press('Enter');
  await expect(legend).toBeHidden();
  if (mobile) {
    await page.setViewportSize({ width: 640, height: 844 });
    await expect(
      controls.getByRole('list', { name: 'Weather risk legend' }),
    ).toBeVisible();
    await expect(legend).toBeHidden();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(
      controls.getByRole('list', { name: 'Weather risk legend' }),
    ).toBeVisible();
  }
  await page.waitForTimeout(200);
  expect(
    requests,
    'Forecast slider, disclosure and responsive changes require no requests',
  ).toEqual([]);
  await help.focus();
  await expect(page.getByRole('tooltip')).toBeVisible();
  const audit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  await testInfo.attach('pass2-axe.json', {
    body: JSON.stringify(audit),
    contentType: 'application/json',
  });
  expect(audit.violations).toEqual([]);
  // Explicitly check offscreen card and table colors as well as the visible tooltip.
  const ratios = await page
    .locator(
      '.identity-dot, .route-identity, article .status-chip, .fastest-chip, .risk-help-tooltip, tr[data-risk] td',
    )
    .evaluateAll((elements) => {
      // Resolve CSS Color 4 values (including Tailwind's oklch) to sRGB.
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true })!;
      const rgb = (value: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = value;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
        return [r, g, b, a / 255];
      };
      const luminance = (value: number[]) =>
        value
          .slice(0, 3)
          .map((n) => n / 255)
          .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
          .reduce((total, n, i) => total + n * [0.2126, 0.7152, 0.0722][i], 0);
      return elements.map((el) => {
        const layers: number[][] = [];
        for (let parent: Element | null = el; parent; parent = parent.parentElement)
          layers.push(rgb(getComputedStyle(parent).backgroundColor));
        let background = [255, 255, 255];
        for (const layer of layers.reverse())
          background = background.map(
            (n, i) => layer[i] * (layer[3] ?? 1) + n * (1 - (layer[3] ?? 1)),
          );
        const foreground = luminance(rgb(getComputedStyle(el).color));
        const back = luminance(background);
        return {
          text: el.textContent,
          ratio:
            (Math.max(foreground, back) + 0.05) / (Math.min(foreground, back) + 0.05),
        };
      });
    });
  expect(ratios.length).toBeGreaterThan(20);
  await testInfo.attach('pass2-contrast.json', {
    body: JSON.stringify(ratios),
    contentType: 'application/json',
  });
  expect(ratios.filter((item) => item.ratio < 4.5)).toEqual([]);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
  ).toBe(false);
});
