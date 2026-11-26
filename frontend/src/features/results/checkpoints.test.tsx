import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../../../../contracts/route-assessment.json';
import { parsePreview } from '../../api/preview';
import CheckpointDetails from './CheckpointDetails';
import RoutePreviewResults from '../planner/RoutePreviewResults';

afterEach(cleanup);

it('explains missing fields and preserves conclusive No Travel and its load rule', () => {
  const point = structuredClone(parsePreview(fixture).routes[0].checkpoints[0]);
  point.weather = { wind_mph: 56, rain_in_hr: null, snow_in_hr: null };
  point.missing_reasons = { wind: null, rain: 'QUOTA_EXHAUSTED', snow: 'NOT_RETURNED' };
  point.risk = {
    level: 'no_travel',
    score: 4,
    min_level: 'no_travel',
    data_status: 'incomplete',
    drivers: ['wind'],
    load_rule_id: 'LR-1',
  };
  const close = vi.fn();
  render(<CheckpointDetails point={point} timeZone="UTC" onClose={close} />);
  expect(screen.getByText(/No Travel/)).toBeDefined();
  expect(screen.getByText(/weather quota/i)).toBeDefined();
  expect(screen.getByText(/not returned/i)).toBeDefined();
  expect(screen.getByText(/LR-1/)).toBeDefined();
  expect(screen.getByText(/incomplete/)).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Close checkpoint details' }));
  expect(close).toHaveBeenCalledOnce();
});

it('provides a keyboard button for every checkpoint and clears selection on route change', () => {
  render(
    <RoutePreviewResults
      preview={parsePreview(fixture)}
      stale={false}
      timeZone="UTC"
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Inspect checkpoint 1' }));
  expect(screen.getByRole('region', { name: 'Checkpoint 1 details' })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: /Route B/ }));
  expect(screen.queryByRole('region', { name: 'Checkpoint 1 details' })).toBeNull();
});
