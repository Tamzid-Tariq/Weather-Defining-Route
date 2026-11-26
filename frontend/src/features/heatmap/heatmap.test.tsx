import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../../../../contracts/route-analysis.json';
import { parseAnalysis } from '../../api/analysis';
import { bindForecast, buildHeatmapFeatures, createForecastStore } from './forecast';
import ForecastControls from './ForecastControls';
import { riskMetadata } from '../../domain/risk';

afterEach(cleanup);
it('batches all 49 hours into native feature state without recreating geometry', () => {
  const heatmap = parseAnalysis(fixture).heatmap!;
  const features = buildHeatmapFeatures(heatmap);
  const target = { setFeatureState: vi.fn() };
  const store = createForecastStore();
  let frame: FrameRequestCallback = () => {};
  const schedule = vi.fn((callback: FrameRequestCallback) => {
    frame = callback;
    return 1;
  });
  const cancel = vi.fn();
  const applied = vi.fn();
  const dispose = bindForecast(target, heatmap, store, applied, schedule, cancel);
  for (let h = 0; h < 49; h++) {
    store.setHour(h);
    frame(0);
    expect(target.setFeatureState).toHaveBeenLastCalledWith(
      { source: 'forecast-areas', id: heatmap.cells.at(-1)!.id },
      {
        level: heatmap.risk_grid[h].at(-1),
        color: riskMetadata[heatmap.risk_grid[h].at(-1)!].color,
        unknown: heatmap.risk_grid[h].at(-1) === 'unknown',
      },
    );
  }
  expect(buildHeatmapFeatures(heatmap)).toEqual(features);
  target.setFeatureState.mockClear();
  store.setHour(1);
  store.setHour(2);
  frame(0);
  expect(target.setFeatureState).toHaveBeenCalledTimes(heatmap.cells.length);
  dispose();
  store.setHour(3);
  expect(target.setFeatureState).toHaveBeenCalledTimes(heatmap.cells.length);
});

it('supports departure/+48, six-hour keyboard steps, counts and explicit Unknown', () => {
  const heatmap = parseAnalysis(fixture).heatmap!;
  heatmap.risk_grid[48] = heatmap.cells.map(() => 'unknown');
  const store = createForecastStore();
  render(<ForecastControls heatmap={heatmap} store={store} timeZone="UTC" />);
  const slider = screen.getByRole('slider');
  fireEvent.keyDown(slider, { key: 'PageUp' });
  expect(store.getSnapshot()).toBe(6);
  fireEvent.keyDown(slider, { key: 'End' });
  expect(store.getSnapshot()).toBe(48);
  expect(screen.getByText(/No forecast weather is available/)).toBeDefined();
  expect(slider.getAttribute('aria-valuetext')).toContain('+48 hours');
  fireEvent.keyDown(slider, { key: 'Home' });
  expect(store.getSnapshot()).toBe(0);
});

it('rejects malformed snapshots instead of inventing safe cells', () => {
  for (const change of [
    (value: typeof fixture) => value.heatmap.risk_grid.pop(),
    (value: typeof fixture) => {
      value.heatmap.risk_grid[0][0] = 'safe';
    },
    (value: typeof fixture) => {
      value.heatmap.cells[0].geometry.coordinates[0][0][0] = Infinity;
    },
  ]) {
    const value = structuredClone(fixture);
    change(value);
    expect(() => parseAnalysis(value)).toThrow('invalid response');
  }
});
