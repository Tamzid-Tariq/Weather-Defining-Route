import { readFileSync } from 'node:fs';
import { test as base, expect, type BrowserContext } from '@playwright/test';

export const appOrigin = 'http://127.0.0.1:4173';
export const stylePath = '/__fixtures__/map-style.json';
const style = readFileSync(new URL('../../contracts/map-style.json', import.meta.url));

export async function guardNetwork(context: BrowserContext) {
  const blockedOrigins: string[] = [];
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== appOrigin) {
      blockedOrigins.push(url.origin);
      await route.abort('blockedbyclient');
    } else if (url.pathname === stylePath) {
      await route.fulfill({ contentType: 'application/json', body: style });
    } else {
      await route.continue();
    }
  });
  await context.routeWebSocket('**/*', (socket) => {
    blockedOrigins.push(new URL(socket.url()).origin);
    socket.close();
  });
  return blockedOrigins;
}

export const test = base.extend<{ offlineGuard: void }>({
  offlineGuard: [
    async ({ context }, use) => {
      const blockedOrigins = await guardNetwork(context);
      const browserErrors: string[] = [];
      context.on('page', (page) => {
        page.on('pageerror', (error) => browserErrors.push(error.name));
        page.on('console', (message) => {
          if (message.type() === 'error') browserErrors.push('console.error');
        });
      });
      await use();
      expect(blockedOrigins, 'No external HTTP or WebSocket attempts').toEqual([]);
      expect(browserErrors, 'No browser runtime errors').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };
