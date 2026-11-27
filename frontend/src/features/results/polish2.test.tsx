import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import fixture from '../../../../contracts/route-analysis.json';
import { parseAnalysis } from '../../api/analysis';
import { routeColors } from '../../domain/routeIdentity';
import AssessmentSummary from './AssessmentSummary';
import RoutePreviewResults from '../planner/RoutePreviewResults';
import ForecastControls from '../heatmap/ForecastControls';
import { createForecastStore } from '../heatmap/forecast';

afterEach(cleanup);

it('uses two banner paragraphs and formats duration criterion values without changing data', () => {
  const data = parseAnalysis(structuredClone(fixture));
  data.recommendation!.deciding_criterion = 'duration';
  data.recommendation!.comparison!.recommended_value = 15300;
  data.recommendation!.comparison!.runner_up_value = 16500;
  const before = JSON.stringify(data);
  const { container } = render(
    <AssessmentSummary routes={data.routes} recommendation={data.recommendation!} />,
  );
  const banner = container.querySelector('.recommendation-banner')!;
  expect(banner.querySelectorAll('p')).toHaveLength(2);
  expect(banner.textContent).toContain('4 h 15 m vs 4 h 35 m');
  expect(banner.textContent).not.toMatch(/15300|16500|seconds/);
  expect(JSON.stringify(data)).toBe(before);
});

it('shares map identity colors and retains known-risk coverage instead of claiming complete weather', () => {
  const data = parseAnalysis(structuredClone(fixture));
  data.routes[0].summary!.data_coverage_ratio = 0.625;
  const { container } = render(
    <AssessmentSummary routes={data.routes} recommendation={data.recommendation!} />,
  );
  const cards = screen.getAllByRole('article');
  for (const [index, card] of cards.entries()) {
    const identity = card.querySelector<HTMLElement>('.route-identity')!;
    expect(identity.textContent).toBe(
      String.fromCharCode(65 + data.routes[index].provider_index),
    );
    const color = document.createElement('span');
    color.style.backgroundColor =
      routeColors[data.routes[index].provider_index % routeColors.length];
    expect(identity.style.backgroundColor).toBe(color.style.backgroundColor);
  }
  expect(cards[0].textContent).toContain('Miles with known risk: 62.5%');
  expect(container.textContent).not.toContain('Weather data:');
  expect(screen.getByText(/Average risk scale: 0 Low/).textContent).toContain(
    '4 No Travel',
  );
  expect(container.querySelector('[data-recommended="true"]')?.className).toContain(
    'border-2 border-slate-900',
  );
  expect(container.querySelector('.fastest-chip')?.className).toContain('bg-white');
});

it('shows checkpoint dates only when the local calendar date changes and preserves weather values', () => {
  const data = parseAnalysis(structuredClone(fixture));
  const route = data.routes.find((item) => item.id === data.recommendation!.route_id)!;
  route.checkpoints.forEach((point, index) => {
    point.eta = new Date(
      Date.parse('2026-11-27T23:30:00Z') + index * 1800000,
    ).toISOString();
  });
  const before = JSON.stringify(data);
  const { container } = render(
    <RoutePreviewResults preview={data} stale={false} timeZone="UTC" />,
  );
  expect(screen.getByRole('heading', { name: 'Route analysis' })).toBeDefined();
  const table = screen.getByRole('region', { name: 'Checkpoint distances and ETAs' });
  expect(table.querySelectorAll('.checkpoint-date')).toHaveLength(2);
  expect(table.querySelector('time')?.textContent).toContain('11:30 PM');
  expect(table.querySelector('thead')?.className).toContain('sticky top-0');
  expect(table.textContent).toContain('Wind mph');
  for (const row of table.querySelectorAll<HTMLElement>('tr[data-risk]')) {
    expect(Boolean(row.style.backgroundColor)).toBe(row.dataset.risk !== 'low');
  }
  expect(container.textContent).toContain('ETA timezone: UTC');
  expect(JSON.stringify(data)).toBe(before);
});

it('keeps missing-forecast warnings in the readout while the mobile legend disclosure is collapsed', () => {
  const heatmap = parseAnalysis(structuredClone(fixture)).heatmap!;
  heatmap.risk_grid[0] = heatmap.cells.map(() => 'unknown');
  const store = createForecastStore();
  render(<ForecastControls heatmap={heatmap} store={store} timeZone="UTC" />);
  const button = screen.getByRole('button', { name: 'Show forecast legend' });
  const extras = document.getElementById(button.getAttribute('aria-controls')!)!;
  expect(extras.dataset.expanded).toBe('false');
  expect(screen.getByRole('status').textContent).toContain(
    'No data is not safe weather',
  );
  expect(extras.contains(screen.getByRole('status'))).toBe(false);
  fireEvent.click(button);
  expect(button.getAttribute('aria-expanded')).toBe('true');
  fireEvent.keyDown(screen.getByRole('slider'), { key: 'End' });
  expect(store.getSnapshot()).toBe(48);
  fireEvent.click(button);
  expect(extras.dataset.expanded).toBe('false');
});
