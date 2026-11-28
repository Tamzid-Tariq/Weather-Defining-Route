import { test, expect } from './fixtures';
import { choosePlaces, continueStep } from './planner';

test.beforeEach(async ({ context }, info) => {
  const id =
    (info.title.split('').reduce((sum, letter) => sum + letter.charCodeAt(0), 0) %
      230) +
    1;
  await context.setExtraHTTPHeaders({ 'X-Forwarded-For': `198.51.100.${id}` });
});
test.describe('departure and cargo controls', () => {
  test.use({ timezoneId: 'Asia/Dhaka' });
  test('users edit date/time and pounds with visible timezone and no API calls', async ({
    page,
  }, info) => {
    await page.clock.install({ time: new Date('2026-11-26T06:15:00Z') });
    await page.goto('/#plan');
    await expect(page.getByRole('button', { name: /^Continue/ })).toBeDisabled();
    await choosePlaces(page);
    const apiRequests: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname.startsWith('/api/'))
        apiRequests.push(request.method());
    });
    const departure = page.getByLabel('Departure date and time');
    const cargo = page.getByLabel('Cargo weight (lb)');
    await expect(departure).toHaveValue('2026-11-26T13:00');
    await expect(page.getByText('Timezone:', { exact: false })).toContainText(
      'Asia/Dhaka \u00b7 UTC+06:00',
    );
    await departure.fill('2026-11-26T14:30');
    await page.getByRole('button', { name: 'In 1 hour', exact: true }).focus();
    await expect(departure).toHaveAttribute('aria-invalid', 'false');
    await continueStep(page);
    await cargo.fill('35000');
    await cargo.press('Tab');
    await expect(cargo).toHaveValue('35,000');
    await expect(cargo).toHaveAttribute('aria-invalid', 'false');
    await cargo.focus();
    await expect(cargo).toHaveValue('35,000');
    await cargo.press('Tab');
    await continueStep(page);
    await continueStep(page);
    await expect(
      page.getByRole('button', { name: 'Analyze routes', exact: true }),
    ).toBeEnabled();
    expect(apiRequests).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath('trip-details.png'),
      fullPage: true,
    });
  });
  test('invalid entries show inline errors and correcting them clears the errors', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-11-26T06:15:00Z') });
    await page.goto('/#plan');
    await choosePlaces(page);
    const departure = page.getByLabel('Departure date and time');
    await departure.fill('2026-11-25T12:00');
    await page.getByRole('button', { name: 'In 1 hour', exact: true }).focus();
    await expect(departure).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('alert')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Continue/ })).toBeDisabled();
    await departure.fill('2026-11-27T14:30');
    await page.getByRole('button', { name: 'In 1 hour', exact: true }).focus();
    await expect(page.getByRole('alert')).toHaveCount(0);
    await continueStep(page);
    const cargo = page.getByLabel('Cargo weight (lb)');
    await cargo.fill('100001');
    await cargo.press('Tab');
    await expect(cargo).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('alert')).toHaveCount(1);
    await expect(page.getByRole('button', { name: /^Continue/ })).toBeDisabled();
    await cargo.fill('0');
    await cargo.press('Tab');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(cargo).toHaveValue('0');
  });
});
test.describe('daylight-saving changes', () => {
  test.use({ timezoneId: 'America/New_York' });
  test('a repeated time needs an explicit valid offset', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-11-01T04:30:00Z') });
    await page.goto('/#plan');
    await choosePlaces(page);
    const departure = page.getByLabel('Departure date and time');
    await departure.fill('2026-11-01T01:30');
    await page.getByRole('button', { name: 'In 1 hour' }).focus();
    await expect(page.getByRole('alert')).toContainText('occurs twice');
    await page.getByLabel('UTC offset').selectOption('-04:00');
    await expect(page.getByRole('alert')).toHaveCount(0);
    await expect(page.getByText('Timezone:', { exact: false })).toContainText(
      'UTC-04:00',
    );
    await page.getByLabel('UTC offset').selectOption('-05:00');
    await expect(page.getByText('Timezone:', { exact: false })).toContainText(
      'UTC-05:00',
    );
    await expect(page.getByRole('alert')).toHaveCount(0);
  });
  test('a nonexistent time is rejected without shifting it to another time', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date('2026-03-08T05:00:00Z') });
    await page.goto('/#plan');
    await choosePlaces(page);
    const departure = page.getByLabel('Departure date and time');
    await departure.fill('2026-03-08T02:30');
    await page.getByRole('button', { name: 'In 1 hour' }).focus();
    await expect(page.getByRole('alert')).toContainText('does not exist');
    await expect(departure).toHaveValue('2026-03-08T02:30');
  });
});
