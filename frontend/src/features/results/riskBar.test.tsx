import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import fixture from '../../../../contracts/route-assessment.json';
import { parsePreview } from '../../api/preview';
import AssessmentSummary from './AssessmentSummary';

afterEach(cleanup);

it('exposes each risk distance on pointer hover and keyboard focus', () => {
  const data = parsePreview(fixture);
  render(
    <AssessmentSummary routes={data.routes} recommendation={data.recommendation!} />,
  );
  const route = screen.getAllByRole('article')[0];
  const segment = within(route).getByRole('button', { name: /^Low: .* miles$/ });
  fireEvent.mouseEnter(segment);
  expect(within(route).getByRole('tooltip').textContent).toBe(
    `Low: ${data.routes[0].summary!.risk_miles.low.toFixed(2)} miles`,
  );
  fireEvent.mouseLeave(segment);
  expect(within(route).queryByRole('tooltip')).toBeNull();
  fireEvent.focus(segment);
  expect(within(route).getByRole('tooltip').id).toBe(
    segment.getAttribute('aria-describedby'),
  );
  fireEvent.mouseLeave(segment);
  expect(within(route).getByRole('tooltip')).toBeDefined();
  fireEvent.blur(segment);
  expect(within(route).queryByRole('tooltip')).toBeNull();
  // Zero-distance categories remain reachable as well as the visible segments.
  expect(within(route).getAllByRole('button', { name: / miles$/ })).toHaveLength(6);
});
