import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import fixture from '../../../../contracts/route-assessment.json';
import { parsePreview } from '../../api/preview';
import RiskMilesBar from './RiskMilesBar';

afterEach(cleanup);

it('dismisses the focused risk tooltip before allowing Escape to close its drawer', () => {
  const route = parsePreview(fixture).routes[0];
  const closeDrawer = vi.fn();
  render(
    <div onKeyDown={closeDrawer}>
      <RiskMilesBar summary={route.summary!} distanceMiles={route.distance_miles} />
    </div>,
  );
  const segment = screen.getByRole('button', { name: /^Low:/ });
  fireEvent.focus(segment);
  expect(screen.getByRole('tooltip')).toBeDefined();
  fireEvent.keyDown(segment, { key: 'Escape' });
  expect(screen.queryByRole('tooltip')).toBeNull();
  expect(closeDrawer).not.toHaveBeenCalled();
  fireEvent.keyDown(segment, { key: 'Escape' });
  expect(closeDrawer).toHaveBeenCalledOnce();
});
