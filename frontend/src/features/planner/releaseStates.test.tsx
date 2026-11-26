import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../../../../contracts/route-assessment.json';
import { parsePreview } from '../../api/preview';
import RouteWarnings from '../results/RouteWarnings';
import AnalysisPending from './AnalysisPending';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it('announces delayed loading at eight seconds and clears its timer on unmount', () => {
  vi.useFakeTimers();
  const view = render(<AnalysisPending action="analysis" />);
  expect(screen.getByRole('status').textContent).toContain('weather');
  expect(screen.getByRole('region').getAttribute('aria-busy')).toBe('true');
  act(() => vi.advanceTimersByTime(7999));
  expect(screen.queryByText(/Still working/)).toBeNull();
  act(() => vi.advanceTimersByTime(1));
  expect(screen.getByRole('status').textContent).toContain('Still working');
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
  render(<AnalysisPending action="preview" />);
  expect(screen.getByRole('status').textContent).not.toContain('Still working');
});

it('dismisses warnings independently and restores notices for a new result', () => {
  const data = parsePreview(fixture);
  data.warnings = ['WEATHER_PARTIAL', 'WEATHER_QUOTA_EXHAUSTED'];
  const view = render(<RouteWarnings preview={data} />);
  fireEvent.click(
    screen.getByRole('button', { name: 'Dismiss warning: WEATHER_PARTIAL' }),
  );
  expect(screen.queryByText(/Some checkpoint or corridor/)).toBeNull();
  expect(screen.getByText(/free weather quota/)).toBeDefined();
  view.rerender(<RouteWarnings preview={structuredClone(data)} />);
  expect(screen.getByText(/Some checkpoint or corridor/)).toBeDefined();
});

it('includes route-specific approximation and fewer-alternative warnings', () => {
  const data = parsePreview(fixture);
  data.routes = data.routes.slice(0, 1);
  data.warnings = ['FEWER_ROUTES_THAN_REQUESTED'];
  data.routes[0].warnings = ['ETA_APPROXIMATED'];
  render(<RouteWarnings preview={data} />);
  expect(screen.getByText('Only 1 route(s) available for this trip.')).toBeDefined();
  expect(
    screen.getByText(/Route A: Distances or arrival times are approximate/),
  ).toBeDefined();
});
