import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';
import { continueStep, editTrip, openDetails } from './planner';
import fixture from '../../contracts/route-analysis.json' with { type: 'json' };

test('wizard validates each answer, reports honest progress and preserves Review edits', async ({
  page,
  context,
}, info) => {
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For':
      info.project.name === 'mobile' ? '203.0.113.202' : '203.0.113.201',
  });
  let analyses = 0;
  await page.route('**/api/v1/route-analyses', (route) => {
    analyses++;
    return route.fulfill({ json: fixture });
  });
  await page.goto('/#plan');
  const progress = page.getByRole('progressbar', { name: 'Completed trip inputs' });
  await expect(progress).toHaveAttribute('aria-valuenow', '0');
  await expect(page.getByRole('button', { name: /^Continue/ })).toBeDisabled();
  const origin = page.getByRole('combobox', { name: 'Origin', exact: true });
  await origin.fill('Chi');
  await page.getByRole('option', { name: 'Chicago, IL, USA' }).waitFor();
  await origin.press('ArrowDown');
  await origin.press('Enter');
  await expect(
    page.getByRole('heading', { name: 'Where are you starting?' }),
  ).toBeVisible();
  await continueStep(page);
  await expect(progress).toHaveAttribute('aria-valuenow', '20');
  await expect(
    page.getByRole('heading', { name: 'Where are you heading?' }),
  ).toBeFocused();
  await page.getByRole('combobox', { name: 'Destination', exact: true }).fill('Det');
  await page.getByRole('option', { name: 'Detroit, MI, USA' }).click();
  await continueStep(page);
  await expect(progress).toHaveAttribute('aria-valuenow', '40');
  await page.getByRole('button', { name: 'In 1 hour', exact: true }).click();
  await continueStep(page);
  await expect(progress).toHaveAttribute('aria-valuenow', '60');
  const cargo = page.getByLabel('Cargo weight (lb)');
  await cargo.fill('100001');
  await cargo.press('Tab');
  await expect(cargo).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('button', { name: /^Continue/ })).toBeDisabled();
  await page.getByRole('button', { name: '30,000 lb', exact: true }).click();
  await cargo.press('Tab');
  await expect(cargo).toHaveValue('30,000');
  await continueStep(page);
  await expect(progress).toHaveAttribute('aria-valuenow', '80');
  await expect(page.getByRole('radio', { name: '25 mi', exact: true })).toBeChecked();
  await continueStep(page);
  await expect(progress).toHaveAttribute('aria-valuenow', '100');
  await expect(page.getByRole('heading', { name: 'Review your trip.' })).toBeFocused();
  await page
    .getByRole('button', { name: 'Edit Cargo weight (lb)', exact: true })
    .click();
  await expect(cargo).toHaveValue('30,000');
  await cargo.fill('40000');
  await cargo.press('Tab');
  await continueStep(page);
  await expect(page.locator('.review-answers')).toContainText('Chicago, IL, USA');
  await expect(page.locator('.review-answers')).toContainText('40,000 lb');
  const audit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  expect(audit.violations).toEqual([]);
  await page.getByRole('button', { name: 'Analyze routes', exact: true }).click();
  await expect(page).toHaveURL(/#results$/);
  await expect(page.locator('form')).toHaveCount(0);
  await expect(
    page.getByRole('heading', { name: 'Weather recommendation', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Trip summary' })).toContainText(
    fixture.request.origin.label,
  );
  await expect(page.locator('#route-details-panel')).toBeHidden();
  const limitations = page.getByLabel('Assessment limitations', { exact: true });
  await limitations.focus();
  await limitations.press('Enter');
  await expect(page.getByRole('note')).toContainText('not for navigation');
  await limitations.press('Escape');
  await expect(page.getByRole('note')).toBeHidden();
  await expect(limitations).toBeFocused();
  await openDetails(page);
  await expect(
    page.getByRole('table', { name: 'Route comparison', exact: true }),
  ).toBeVisible();
  if (info.project.name === 'mobile') {
    await page.getByRole('button', { name: 'Full', exact: true }).click();
    const sheet = (await page.locator('#route-details-panel').boundingBox())!;
    const notices = (await page.locator('.map-notices').boundingBox())!;
    const legend = (await page.locator('.map-risk-legend').boundingBox())!;
    expect(sheet.y).toBeGreaterThan(notices.y + notices.height);
    expect(sheet.y).toBeGreaterThan(legend.y + legend.height);
    await page.getByRole('button', { name: 'Half', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Details', exact: true }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Forecast heatmap', exact: true }).click();
  const slider = page.getByRole('slider');
  await expect(slider).toBeVisible();
  await expect(page.getByRole('list', { name: 'Weather risk legend' })).toBeVisible();
  await page.waitForTimeout(100);
  const sliderRequests: string[] = [];
  page.on('request', (request) => sliderRequests.push(request.url()));
  await slider.press('End');
  await expect(page.locator('canvas')).toHaveAttribute('data-forecast-hour', '48');
  await slider.press('Home');
  await expect(page.locator('canvas')).toHaveAttribute('data-forecast-hour', '0');
  expect(sliderRequests).toEqual([]);
  await editTrip(page, 'Cargo weight (lb)');
  await expect(cargo).toHaveValue('40,000');
  await cargo.fill('41000');
  await cargo.press('Tab');
  await continueStep(page);
  await page.goBack();
  await expect(page).toHaveURL(/#results$/);
  await expect(page.getByText(/Out of date/)).toBeVisible();
  await expect(page.locator('form')).toHaveCount(0);
  await page.goForward();
  await expect(page).toHaveURL(/#plan$/);
  await expect(page.locator('.review-answers')).toContainText('41,000 lb');
  expect(analyses).toBe(1);
  await page.screenshot({ path: info.outputPath('wizard-edit.png') });
});
