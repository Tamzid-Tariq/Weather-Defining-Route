import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../../../../contracts/route-assessment.json';
import { parsePreview } from '../../api/preview';
import CheckpointDetails from './CheckpointDetails';

afterEach(cleanup);

it('keeps short local sample times, identifies day changes and dismisses only the checkpoint first', () => {
  const point = structuredClone(parsePreview(fixture).routes[0].checkpoints[0]);
  point.eta = '2026-11-27T08:00:00Z';
  point.weather_timestamps = {
    wind: '2026-11-27T08:00:00Z',
    rain: '2026-11-28T09:00:00Z',
    snow: null,
  };
  point.weather = { wind_mph: 10, rain_in_hr: 0.01, snow_in_hr: null };
  const closePoint = vi.fn();
  const closeDrawer = vi.fn();
  render(
    <div onKeyDown={closeDrawer}>
      <CheckpointDetails point={point} timeZone="UTC" onClose={closePoint} />
    </div>,
  );
  expect(screen.getByText('ETA: Nov 27, 2026 · 8:00 AM')).toBeDefined();
  expect(screen.getByText('10.0 · Sample 8:00 AM')).toBeDefined();
  expect(screen.getByText('0.010 · Sample Nov 28, 2026 · 9:00 AM')).toBeDefined();
  expect(screen.getByText('10.0 · Sample 8:00 AM').title).toContain('UTC');
  fireEvent.keyDown(screen.getByRole('region'), { key: 'Escape' });
  expect(closePoint).toHaveBeenCalledOnce();
  expect(closeDrawer).not.toHaveBeenCalled();
});
