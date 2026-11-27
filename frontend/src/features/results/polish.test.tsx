import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../../../../contracts/route-analysis.json';
import { parseAnalysis } from '../../api/analysis';
import {
  formatAverageRisk,
  formatDuration,
  formatTripTime,
  formatModerateDifference,
} from '../../domain/presentation';
import AssessmentSummary from './AssessmentSummary';
import RoutePreviewResults from '../planner/RoutePreviewResults';
import ForecastControls from '../heatmap/ForecastControls';
import { createForecastStore } from '../heatmap/forecast';

afterEach(cleanup);

it('formats display values consistently without losing duration hour rollover', () => {
  expect(formatDuration(42900)).toBe('11 h 55 m');
  expect(formatDuration(3599)).toBe('1 h 0 m');
  expect(formatDuration(1200)).toBe('0 h 20 m');
  expect(formatAverageRisk(1.12549)).toBe('1.125');
  expect(formatAverageRisk(0)).toBe('0.000');
  expect(formatAverageRisk(null)).toBe('No data');
  expect(formatModerateDifference(25, 50)).toBe('25.00 fewer Moderate miles');
  expect(formatModerateDifference(50, 25)).toBe('25.00 more Moderate miles');
  expect(formatModerateDifference(25.0000000001, 25)).toBe(
    'Same Moderate miles (to 0.01 mi)',
  );
  expect(formatTripTime('2026-11-27T08:00:00Z', 'UTC')).toBe('8:00 AM');
});

it('shows positive risk chips, the actual trade-off, and a fastest badge without changing rank', () => {
  const data = parseAnalysis(structuredClone(fixture));
  const before = JSON.stringify(data);
  render(
    <AssessmentSummary
      routes={data.routes}
      recommendation={data.recommendation!}
      timeZone="UTC"
      departure="2026-11-25T23:00:00Z"
    />,
  );
  for (const [index, article] of screen.getAllByRole('article').entries()) {
    const chips = article.querySelectorAll('.risk-chip');
    const positive = Object.values(data.routes[index].summary!.risk_miles).filter(
      (miles) => miles > 0,
    );
    expect(chips).toHaveLength(positive.length);
    expect(within(article).queryByText('UTC')).toBeNull();
  }
  const fastest = data.routes.toSorted(
    (a, b) => a.duration_seconds - b.duration_seconds,
  )[0];
  expect(screen.getByText('Fastest').closest('article')?.textContent).toContain(
    `Route ${String.fromCharCode(65 + fastest.provider_index)}`,
  );
  expect(screen.getByText(/h \d+ m vs Route/).textContent).toContain(
    '5 h 20 m vs Route A 5 h 0 m',
  );
  expect(screen.getByText(/Same Moderate miles/)).toBeDefined();
  expect(screen.getAllByText(/Arrival Nov/).length).toBeGreaterThan(0);
  expect(JSON.stringify(data)).toBe(before);
});

it('initially selects the validated recommendation, preserves manual selection, and resets for a new result', () => {
  const data = parseAnalysis(structuredClone(fixture));
  const view = render(
    <RoutePreviewResults preview={data} stale={false} timeZone="UTC" />,
  );
  const selected = () =>
    screen
      .getByRole('group', { name: 'Select preview route' })
      .querySelector('[aria-pressed="true"]')!;
  expect(selected().textContent).toContain('Route B');
  fireEvent.click(screen.getByRole('button', { name: /^Route A/ }));
  expect(selected().textContent).toContain('Route A');
  view.rerender(<RoutePreviewResults preview={data} stale timeZone="UTC" />);
  expect(selected().textContent).toContain('Route A');
  view.rerender(
    <RoutePreviewResults
      preview={structuredClone(data)}
      stale={false}
      timeZone="UTC"
    />,
  );
  expect(selected().textContent).toContain('Route B');
});

it('falls back to the first route when no recommendation is available', () => {
  const data = parseAnalysis(structuredClone(fixture));
  delete data.recommendation;
  render(<RoutePreviewResults preview={data} stale={false} timeZone="UTC" />);
  expect(
    screen.getByRole('button', { name: /^Route A/ }).getAttribute('aria-pressed'),
  ).toBe('true');
});

it('keeps forecast details collapsed and only shows populated counts at each local hour', () => {
  const heatmap = parseAnalysis(structuredClone(fixture)).heatmap!;
  heatmap.risk_grid[0] = heatmap.cells.map(() => 'unknown');
  heatmap.risk_grid[48] = heatmap.cells.map(() => 'moderate');
  const store = createForecastStore();
  const fetch = vi.spyOn(globalThis, 'fetch');
  render(<ForecastControls heatmap={heatmap} store={store} timeZone="UTC" />);
  const legend = screen.getByLabelText('Forecast risk counts');
  expect(legend.textContent).toContain('No data');
  expect(legend.textContent).not.toContain('Low');
  expect(screen.getByText('Forecast cell details').closest('details')?.open).toBe(
    false,
  );
  fireEvent.keyDown(screen.getByRole('slider'), { key: 'End' });
  expect(legend.textContent).toContain('Moderate');
  expect(legend.textContent).not.toContain('No data');
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockRestore();
});
