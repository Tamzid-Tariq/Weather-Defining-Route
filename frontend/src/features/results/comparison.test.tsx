import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../../../../contracts/route-assessment.json';
import { parsePreview } from '../../api/preview';
import RouteComparison from './RouteComparison';

afterEach(cleanup);
it('uses backend rank order and preserves No Travel before missing-data reasons', () => {
  const routes = parsePreview(fixture).routes;
  routes[0] = {
    ...routes[0],
    eligible: false,
    rank: null,
    ineligibility_reasons: [
      { code: 'NO_TRAVEL_CONDITION', checkpoint_index: 0 },
      { code: 'INSUFFICIENT_WEATHER_DATA', checkpoint_index: 1 },
    ],
  };
  routes[1] = { ...routes[1], eligible: true, rank: 2 };
  routes[2] = { ...routes[2], eligible: true, rank: 1 };
  const select = vi.fn();
  render(
    <RouteComparison
      routes={routes}
      selectedId={routes[1].id}
      onSelect={select}
      timeZone="UTC"
    />,
  );
  const rows = within(
    screen.getByRole('table', { name: 'Route comparison' }),
  ).getAllByRole('row');
  expect(rows[1].textContent).toContain('Recommended');
  expect(rows[3].textContent).toContain('Not recommended: No Travel condition');
  fireEvent.click(screen.getByRole('button', { name: 'Choose alternative C' }));
  expect(select).toHaveBeenCalledWith('route-2');
});
