import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import fixture from '../../../../contracts/route-assessment.json';
import { parsePreview } from '../../api/preview';
import AssessmentSummary, { recommendationText } from './AssessmentSummary';

afterEach(cleanup);

describe('backend assessment presentation', () => {
  it('accepts the shared contract and presents all routes and risk miles', () => {
    const data = parsePreview(fixture);
    render(
      <AssessmentSummary routes={data.routes} recommendation={data.recommendation!} />,
    );
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(
      screen.getByRole('heading', { name: 'Weather recommendation' }),
    ).toBeDefined();
    expect(
      screen.getByText(/has the fewest|has the lowest|only eligible|tie-break/),
    ).toBeDefined();
    expect(screen.getAllByText(/\? No data/)).toHaveLength(3);
  });

  it.each(['insufficient_data', 'no_eligible_route', 'no_routes'] as const)(
    'explains %s without inventing a recommendation',
    (status) => {
      const result = {
        status,
        route_id: null,
        deciding_criterion: null,
        comparison: null,
      };
      expect(recommendationText(result)).not.toContain('is recommended');
      render(<AssessmentSummary routes={[]} recommendation={result} />);
      expect(screen.getByRole('status')).toBeDefined();
    },
  );

  it('rejects malformed assessment fields before rendering', () => {
    const data = structuredClone(fixture);
    data.routes[0].summary.risk_miles.low = -1;
    expect(() => parsePreview(data)).toThrow('invalid response');
  });
});
