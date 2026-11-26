import { test, expect } from '@playwright/test';
import { appOrigin, guardNetwork } from './fixtures';

test('network guard blocks external fetch and WebSocket before connection', async ({
  browser,
}) => {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  try {
    const blocked = await guardNetwork(context);
    const page = await context.newPage();
    await page.goto(appOrigin);
    const fetchBlocked = await page.evaluate(async () => {
      try {
        await fetch('https://blocked.invalid/provider');
        return false;
      } catch {
        return true;
      }
    });
    expect(fetchBlocked).toBe(true);
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const socket = new WebSocket('wss://blocked.invalid/stream');
          socket.addEventListener('close', () => resolve(), { once: true });
        }),
    );
    expect(blocked).toEqual(['https://blocked.invalid', 'wss://blocked.invalid']);
  } finally {
    await context.close();
  }
});
