import type { Page } from '@playwright/test';

export const continueStep = (page: Page) =>
  page.getByRole('button', { name: /^Continue/ }).click();
export async function choosePlaces(page: Page) {
  await page.getByRole('combobox', { name: 'Origin', exact: true }).fill('Chi');
  await page.getByRole('option', { name: 'Chicago, IL, USA', exact: true }).click();
  await continueStep(page);
  await page.getByRole('combobox', { name: 'Destination', exact: true }).fill('Det');
  await page.getByRole('option', { name: 'Detroit, MI, USA', exact: true }).click();
  await continueStep(page);
}
export async function fillTrip(
  page: Page,
  options: { cargo?: string; departure?: string; interval?: string } = {},
) {
  await choosePlaces(page);
  if (options.departure)
    await page.getByLabel('Departure date and time').fill(options.departure);
  await continueStep(page);
  await page.getByLabel('Cargo weight (lb)').fill(options.cargo ?? '0');
  await continueStep(page);
  if (options.interval)
    await page
      .getByRole('radio', { name: `${options.interval} mi`, exact: true })
      .check();
  await continueStep(page);
}
export async function editTrip(page: Page, answer: string) {
  await page.getByRole('button', { name: 'Edit trip', exact: true }).click();
  await page.getByRole('button', { name: `Edit ${answer}`, exact: true }).click();
}
export async function openDetails(page: Page) {
  const button = page.getByRole('button', { name: 'Details', exact: true });
  if ((await button.getAttribute('aria-expanded')) !== 'true') await button.click();
}
