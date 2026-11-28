import { openDetails } from './planner';
import { fillTrip } from './planner';
import type { BrowserContext, Page, TestInfo } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './fixtures';
import fixture from '../../contracts/route-analysis.json' with { type: 'json' };

test.use({ timezoneId: 'UTC' });

async function prepare(
  page: Page,
  context: BrowserContext,
  info: TestInfo,
  ip: number,
) {
  await context.setExtraHTTPHeaders({
    'X-Forwarded-For': `192.0.2.${ip + (info.project.name === 'mobile' ? 20 : 0)}`,
  });
  await page.goto('/#plan');
  await fillTrip(page, {
    departure: new Date(Date.now() + 2 * 3600000).toISOString().slice(0, 16),
  });
}

const canvasFor = (page: Page) =>
  page
    .getByRole('region', { name: 'All route alternatives on a map' })
    .locator('canvas');

test('complete trip uses the real mock API, keyboard risk values and local forecast state', async ({
  page,
  context,
}, info) => {
  await prepare(page, context, info, 100);
  let analyses = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/api/v1/route-analyses')) analyses++;
  });
  const response = page.waitForResponse((item) =>
    item.url().endsWith('/api/v1/route-analyses'),
  );
  await page.getByRole('button', { name: 'Analyze routes', exact: true }).click();
  const result = await response;
  expect(result.status()).toBe(200);
  const data = await result.json();
  expect(data.provider_mode).toBe('mock');
  expect(data.routes).toHaveLength(3);
  expect(
    data.routes.find(
      (route: { id: string }) => route.id === data.recommendation.route_id,
    ).eligible,
  ).toBe(true);
  const canvas = canvasFor(page);
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '3');
  await openDetails(page);
  const summary = page.locator(
    'section[aria-label="Weather recommendation and risk distances"]',
  );
  const card = summary.getByRole('article').first();
  const riskValue = card.getByRole('button', { name: /^Low: .* miles$/ });
  await riskValue.focus();
  await expect(card.getByRole('tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(card.getByRole('tooltip')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close details', exact: true }).click();
  await page.getByRole('button', { name: /Route B/ }).click();
  await openDetails(page);
  await expect(canvas).toHaveAttribute('data-selected-route', 'route-1');
  await page.getByRole('button', { name: 'Inspect checkpoint 1', exact: true }).click();
  await expect(page.locator('.maplibregl-popup')).toContainText('Checkpoint 1');
  await expect(page.locator('.maplibregl-popup')).toContainText('ETA:');
  await expect(page.locator('.maplibregl-popup-close-button')).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .getByRole('button', { name: 'Close details', exact: true })
        .evaluate((el) => {
          const box = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          );
        }),
    )
    .toBe(true);
  await page
    .locator('.maplibregl-popup')
    .getByRole('button', { name: 'Close checkpoint details' })
    .click();
  await page.mouse.move(0, 0);
  await page.getByRole('heading', { name: 'Weather recommendation' }).focus();
  const recommended = await summary.textContent();
  await page.getByRole('button', { name: 'Forecast heatmap', exact: true }).click();
  await expect
    .poll(async () => Number(await canvas.getAttribute('data-rendered-cell-count')))
    .toBeGreaterThan(0);
  await page.getByRole('slider').press('End');
  await expect(canvas).toHaveAttribute('data-forecast-hour', '48');
  await page.getByRole('slider').press('Home');
  await expect(canvas).toHaveAttribute('data-forecast-hour', '0');
  await expect(summary).toHaveText(recommended ?? '');
  expect(analyses).toBe(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});

function unavailable(kind: 'unknown' | 'no_travel') {
  return {
    ...fixture,
    routes: fixture.routes.map((route) => ({
      ...route,
      eligible: false,
      rank: null,
      ineligibility_reasons: [
        {
          code:
            kind === 'unknown' ? 'INSUFFICIENT_WEATHER_DATA' : 'NO_TRAVEL_CONDITION',
          checkpoint_index: 0,
        },
      ],
      checkpoints: route.checkpoints.map((point) => ({
        ...point,
        weather:
          kind === 'unknown'
            ? { wind_mph: null, rain_in_hr: null, snow_in_hr: null }
            : { wind_mph: 70, rain_in_hr: 0, snow_in_hr: 0 },
        weather_timestamps:
          kind === 'unknown'
            ? { wind: null, rain: null, snow: null }
            : point.weather_timestamps,
        missing_reasons:
          kind === 'unknown'
            ? { wind: 'PROVIDER_ERROR', rain: 'PROVIDER_ERROR', snow: 'PROVIDER_ERROR' }
            : point.missing_reasons,
        risk: {
          level: kind,
          score: kind === 'unknown' ? null : 4,
          min_level: kind === 'unknown' ? null : 'no_travel',
          data_status: kind === 'unknown' ? 'missing' : 'ok',
          drivers: kind === 'unknown' ? [] : ['wind'],
          load_rule_id: kind === 'unknown' ? null : 'LR-1',
        },
      })),
      zones: route.zones.map((zone) => ({ ...zone, risk_level: kind })),
      summary: {
        risk_miles: {
          low: 0,
          moderate: 0,
          high: 0,
          severe: 0,
          no_travel: kind === 'no_travel' ? route.distance_miles : 0,
          unknown: kind === 'unknown' ? route.distance_miles : 0,
        },
        average_risk_score: kind === 'unknown' ? null : 4,
        max_risk_level: kind === 'unknown' ? null : 'no_travel',
        data_coverage_ratio: kind === 'unknown' ? 0 : 1,
      },
    })),
    recommendation: {
      status: kind === 'unknown' ? 'insufficient_data' : 'no_eligible_route',
      route_id: null,
      deciding_criterion: null,
      comparison: null,
    },
    heatmap: {
      ...fixture.heatmap,
      risk_grid: fixture.heatmap.risk_grid.map((row) => row.map(() => kind)),
    },
    warnings:
      kind === 'unknown'
        ? [
            {
              code: 'WEATHER_UNAVAILABLE',
              message: 'Synthetic unavailable forecast',
              route_id: null,
            },
          ]
        : [],
  };
}

test('loading, unknown, no-travel, zero/fewer routes and partial-grid cases stay explicit', async ({
  page,
  context,
}, info) => {
  test.setTimeout(45000);
  let payload: object = unavailable('unknown');
  let first = true;
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/route-analyses', async (route) => {
    if (first) {
      first = false;
      await waiting;
    }
    await route.fulfill({ json: payload });
  });
  await prepare(page, context, info, 101);
  const analyze = async (waitForResult = true) => {
    if (new URL(page.url()).hash === '#results')
      await page.getByRole('button', { name: 'Edit trip', exact: true }).click();
    const response = waitForResult
      ? page.waitForResponse((item) => item.url().endsWith('/api/v1/route-analyses'))
      : null;
    await page.getByRole('button', { name: 'Analyze routes', exact: true }).click();
    if (response) {
      await response;
      await expect(page.locator('.results-screen')).toHaveAttribute(
        'data-pending',
        'false',
      );
    }
  };
  await analyze(false);
  await expect(
    page.getByRole('region', { name: 'Loading route results' }),
  ).toHaveAttribute('aria-busy', 'true');
  await expect(
    page.getByRole('heading', { name: 'Analyzing routes…', exact: true }),
  ).toBeVisible();
  await expect(page.locator('form')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: 'Analyze routes', exact: true }),
  ).toHaveCount(0);
  release();
  const canvas = canvasFor(page);
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '3');
  await expect(
    page.getByRole('button', { name: 'Show recommended route on map' }),
  ).toHaveCount(0);
  await openDetails(page);
  await expect(
    page.getByText(/Incomplete ETA weather prevents assessment/),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Forecast heatmap', exact: true }).click();
  await expect(
    page.getByText(/No forecast weather is available at this hour/),
  ).toBeVisible();
  await page.getByRole('slider').press('End');
  await expect(canvas).toHaveAttribute('data-forecast-hour', '48');
  await expect
    .poll(async () =>
      JSON.parse((await canvas.getAttribute('data-forecast-state-levels')) ?? '[]'),
    )
    .toEqual(fixture.heatmap.cells.map(() => 'unknown'));
  await page
    .getByRole('button', { name: 'Dismiss warning: WEATHER_UNAVAILABLE' })
    .click();
  await expect(page.getByRole('region', { name: 'Analysis warnings' })).toHaveCount(0);
  // Dismissing a warning never removes checkpoint or forecast No data evidence.
  await expect(
    page.getByText(/No forecast weather is available at this hour/),
  ).toBeVisible();

  payload = unavailable('no_travel');
  await analyze();
  await openDetails(page);
  await expect(page.getByText(/Every route has a No Travel condition/)).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Show recommended route on map' }),
  ).toHaveCount(0);
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '3');

  payload = {
    ...fixture,
    routes: [],
    heatmap: null,
    recommendation: {
      status: 'no_routes',
      route_id: null,
      deciding_criterion: null,
      comparison: null,
    },
    warnings: [
      { code: 'NO_ROUTES', message: 'No routes were returned.', route_id: null },
    ],
  };
  await analyze();
  await expect(
    page.getByRole('region', { name: 'All route alternatives on a map' }),
  ).toHaveCount(0);
  await expect(page.getByRole('slider')).toHaveCount(0);
  await expect(page.getByRole('table', { name: /checkpoint ETAs/ })).toHaveCount(0);
  await expect(
    page.getByText(/No routes were returned for this trip. Try different/),
  ).toBeVisible();

  const winner = fixture.routes.find(
    (route) => route.id === fixture.recommendation.route_id,
  )!;
  payload = {
    ...fixture,
    routes: [{ ...winner, rank: 1 }],
    recommendation: {
      ...fixture.recommendation,
      deciding_criterion: 'only_eligible_route',
      comparison: null,
    },
    warnings: [
      {
        code: 'FEWER_ROUTES_THAN_REQUESTED',
        message: 'One available route.',
        route_id: null,
      },
    ],
  };
  await analyze();
  await openDetails(page);
  await expect(page.getByText(/is the only eligible route/)).toBeVisible();
  await expect(canvas).toHaveAttribute('data-rendered-route-count', '1');
  await expect(page.getByRole('region', { name: 'Analysis warnings' })).toContainText(
    'Only 1 route(s)',
  );

  payload = {
    ...fixture,
    heatmap: {
      ...fixture.heatmap,
      risk_grid: fixture.heatmap.risk_grid.map((row) =>
        row.map((level, index) => (index === 0 ? 'unknown' : level)),
      ),
    },
    warnings: [
      {
        code: 'WEATHER_PARTIAL',
        message: 'One synthetic missing area.',
        route_id: null,
      },
    ],
  };
  await analyze();
  await openDetails(page);
  await expect(
    page.getByRole('button', { name: 'Show recommended route on map' }),
  ).toBeVisible();
  await expect(page.getByRole('region', { name: 'Analysis warnings' })).toContainText(
    'Unknown areas are shown as No data',
  );
  const audit = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze();
  await info.attach('axe-release-warning-results.json', {
    body: JSON.stringify(audit),
    contentType: 'application/json',
  });
  expect(audit.violations).toEqual([]);
  await info.attach('release-warning-results.png', {
    body: await page.screenshot(),
    contentType: 'image/png',
  });
});
