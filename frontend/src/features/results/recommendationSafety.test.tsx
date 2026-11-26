import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import analysisFixture from '../../../../contracts/route-analysis.json';
import assessmentFixture from '../../../../contracts/route-assessment.json';
import { parseAnalysis } from '../../api/analysis';
import { parsePreview, type PreviewRoute } from '../../api/preview';
import AssessmentSummary from './AssessmentSummary';
import RouteComparison from './RouteComparison';

afterEach(cleanup);

const contradictions: [string, (route: PreviewRoute) => void][] = [
  [
    'reported ineligible No Travel route',
    (route) => {
      route.eligible = false;
      route.rank = null;
      route.ineligibility_reasons = [
        { code: 'NO_TRAVEL_CONDITION', checkpoint_index: 0 },
      ];
      Object.assign(route.checkpoints[0].risk!, { level: 'no_travel', score: 4 });
    },
  ],
  [
    'ineligible flag with rank one',
    (route) => {
      route.eligible = false;
    },
  ],
  [
    'unranked route',
    (route) => {
      route.rank = null;
    },
  ],
  [
    'route ranked second',
    (route) => {
      route.rank = 2;
    },
  ],
  [
    'No Travel reason',
    (route) => {
      route.ineligibility_reasons = [
        { code: 'NO_TRAVEL_CONDITION', checkpoint_index: 0 },
      ];
    },
  ],
  [
    'No Travel checkpoint',
    (route) => {
      Object.assign(route.checkpoints[0].risk!, { level: 'no_travel', score: 4 });
    },
  ],
  [
    'unknown checkpoint',
    (route) => {
      Object.assign(route.checkpoints[0].risk!, { level: 'unknown', score: null });
    },
  ],
  [
    'incomplete ETA risk',
    (route) => {
      route.checkpoints[0].risk!.data_status = 'incomplete';
    },
  ],
  [
    'missing weather despite ok risk',
    (route) => {
      route.checkpoints[0].weather!.snow_in_hr = null;
    },
  ],
  [
    'missing sample timestamp',
    (route) => {
      route.checkpoints[0].weather_timestamps!.rain = null;
    },
  ],
  [
    'reported missing weather',
    (route) => {
      route.checkpoints[0].missing_reasons!.rain = 'NOT_RETURNED';
    },
  ],
  [
    'No Travel summary',
    (route) => {
      route.summary!.risk_miles.no_travel = 1;
    },
  ],
  [
    'unknown summary miles',
    (route) => {
      route.summary!.risk_miles.unknown = 1;
    },
  ],
  [
    'No Travel zone',
    (route) => {
      route.zones![0].risk_level = 'no_travel';
    },
  ],
];

describe('contradictory recommendations fail closed', () => {
  it.each(contradictions)('rejects %s in both API responses', (_name, mutate) => {
    const route = structuredClone(parsePreview(assessmentFixture).routes[1]);
    mutate(route);
    const assessment = structuredClone(assessmentFixture);
    Object.assign(assessment.routes[1], route);
    const analysis = structuredClone(analysisFixture);
    Object.assign(analysis.routes[1], route);
    expect(() => parsePreview(assessment)).toThrow('invalid response');
    expect(() => parseAnalysis(analysis)).toThrow('invalid response');
  });

  it.each(contradictions)('suppresses unsafe summary UI for %s', (_name, mutate) => {
    const data = parsePreview(structuredClone(assessmentFixture));
    mutate(data.routes[1]);
    render(
      <AssessmentSummary
        routes={data.routes}
        recommendation={data.recommendation!}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      'assessment is inconsistent',
    );
    expect(screen.getByRole('status').textContent).not.toContain('has the fewest');
    expect(screen.queryByText(/Compared with/)).toBeNull();
    expect(screen.queryByText(/min slower than/)).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Show recommended route on map' }),
    ).toBeNull();
    expect(screen.queryByRole('heading', { name: /Recommended/ })).toBeNull();
    expect(screen.getAllByRole('article')).toHaveLength(3);
    expect(screen.getAllByRole('button', { name: /Show alternative/ })).toHaveLength(3);
  });

  it.each(contradictions)(
    'does not label %s recommended in the comparison',
    (_name, mutate) => {
      const data = parsePreview(structuredClone(assessmentFixture));
      mutate(data.routes[1]);
      render(
        <RouteComparison
          routes={data.routes}
          selectedId="route-1"
          onSelect={vi.fn()}
          timeZone="UTC"
        />,
      );
      const row = screen
        .getByRole('button', { name: 'Choose alternative B' })
        .closest('tr')!;
      expect(within(row).queryByText('Recommended')).toBeNull();
    },
  );

  it('retains a conforming recommendation and its map action', () => {
    const data = parsePreview(assessmentFixture);
    expect(parseAnalysis(analysisFixture).recommendation).toEqual(data.recommendation);
    render(
      <AssessmentSummary
        routes={data.routes}
        recommendation={data.recommendation!}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByText(/has the fewest Severe-risk miles/)).toBeDefined();
    expect(
      screen.getByRole('button', { name: 'Show recommended route on map' }),
    ).toBeDefined();
    expect(screen.getByRole('heading', { name: /Route B.*Recommended/ })).toBeDefined();
  });

  it('withholds the recommendation when its route is absent', () => {
    const data = parsePreview(assessmentFixture);
    data.routes = data.routes.filter(
      (route) => route.id !== data.recommendation!.route_id,
    );
    render(
      <AssessmentSummary
        routes={data.routes}
        recommendation={data.recommendation!}
        onSelect={vi.fn()}
      />,
    );
    expect(screen.getByRole('status').textContent).toContain(
      'assessment is inconsistent',
    );
    expect(
      screen.queryByRole('button', { name: 'Show recommended route on map' }),
    ).toBeNull();
  });
});
