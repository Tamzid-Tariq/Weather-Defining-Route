import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import fixture from '../../../../contracts/route-assessment.json';
import { parsePreview, type RiskLevel } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';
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
    for (const [index, article] of screen.getAllByRole('article').entries()) {
      const expected = Object.entries(data.routes[index].summary!.risk_miles)
        .filter(([, miles]) => miles > 0)
        .map(([level, miles]) => [
          `${riskMetadata[level as RiskLevel].symbol} ${riskMetadata[level as RiskLevel].label}`,
          `${miles.toFixed(2)} mi`,
        ]);
      const displayed = Array.from(article.querySelectorAll('.risk-chip')).map(
        (chip) => [
          chip.querySelector('dt')!.textContent,
          chip.querySelector('dd')!.textContent,
        ],
      );
      expect(displayed).toEqual(expected);
    }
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
