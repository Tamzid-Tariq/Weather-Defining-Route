import type { PreviewRoute, Recommendation, RiskLevel } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';

function routeName(id: string | null, routes: PreviewRoute[]): string {
  const route = routes.find((item) => item.id === id);
  return route ? `Route ${String.fromCharCode(65 + route.provider_index)}` : 'Route';
}

function comparisonValues(a: number, b: number): [string, string] {
  for (let precision = 4; precision <= 17; precision++) {
    const values: [string, string] = [
      a.toLocaleString('en-US', { maximumSignificantDigits: precision }),
      b.toLocaleString('en-US', { maximumSignificantDigits: precision }),
    ];
    if (values[0] !== values[1]) return values;
  }
  return [String(a), String(b)];
}

export function recommendationText(
  result: Recommendation,
  routes: PreviewRoute[] = [],
): string {
  if (result.status === 'no_routes') return 'No routes were returned for this trip.';
  if (result.status === 'insufficient_data')
    return 'No route meets the recommendation criteria. Incomplete ETA weather prevents assessment of at least one route.';
  if (result.status === 'no_eligible_route')
    return 'Every route has a No Travel condition. Consider postponing or changing departure time.';
  const criteria = {
    only_eligible_route:
      'is the only eligible route: complete ETA weather and no No Travel conditions',
    severe_miles: 'has the fewest Severe-risk miles',
    high_miles: 'has the fewest High-risk miles',
    average_risk: 'has the lowest average risk',
    duration:
      'has the shortest travel time among routes tied on the preceding risk criteria',
    tie_break:
      'won the deterministic distance/provider-order tie-break after risk and time tied',
  };
  return `${routeName(result.route_id, routes)} ${criteria[result.deciding_criterion ?? 'tie_break']}.`;
}

export default function AssessmentSummary({
  routes,
  recommendation,
  onSelect,
  timeZone = 'UTC',
  departure,
}: {
  routes: PreviewRoute[];
  recommendation: Recommendation;
  onSelect?: (id: string) => void;
  timeZone?: string;
  departure?: string;
}) {
  const recommended = routes.find((route) => route.id === recommendation.route_id);
  const fastest = routes
    .filter((route) => route.eligible)
    .toSorted((a, b) => a.duration_seconds - b.duration_seconds)[0];
  const time = (value: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'longOffset',
    }).format(new Date(value));
  const compared = recommendation.comparison
    ? comparisonValues(
        recommendation.comparison.recommended_value,
        recommendation.comparison.runner_up_value,
      )
    : null;
  return (
    <section
      aria-label="Weather recommendation and risk distances"
      className="mt-4 space-y-4"
    >
      <div
        role="status"
        className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950"
      >
        <h3
          id="recommendation-heading"
          tabIndex={-1}
          className="font-semibold focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          Weather recommendation
        </h3>
        <p className="mt-1">{recommendationText(recommendation, routes)}</p>
        {recommended &&
          fastest &&
          recommended.duration_seconds > fastest.duration_seconds && (
            <p className="mt-2">
              About{' '}
              {Math.ceil(
                (recommended.duration_seconds - fastest.duration_seconds) / 60,
              )}{' '}
              min slower than Route {String.fromCharCode(65 + fastest.provider_index)}.
            </p>
          )}
        {recommended && onSelect && (
          <button
            type="button"
            onClick={() => onSelect(recommended.id)}
            className="mt-3 min-h-11 rounded-lg border border-blue-300 bg-white px-3 focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            Show recommended route on map
          </button>
        )}
        {recommendation.comparison && (
          <p className="mt-2">
            Compared with{' '}
            {routeName(recommendation.comparison.runner_up_route_id, routes)}:{' '}
            {compared?.[0]} vs {compared?.[1]} (
            {recommendation.deciding_criterion === 'duration'
              ? 'seconds'
              : recommendation.deciding_criterion?.replaceAll('_', ' ')}
            ).
          </p>
        )}
        <p className="mt-2 text-xs">
          Weather decision support only. This does not certify safe or legally permitted
          travel.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {routes.map((route) => (
          <article
            key={route.id}
            className="rounded-xl border border-slate-200 p-3 text-sm"
          >
            <h3 className="font-semibold">
              Route {String.fromCharCode(65 + route.provider_index)} ·{' '}
              {route.rank === 1
                ? 'Recommended'
                : route.eligible
                  ? 'Eligible'
                  : 'Not recommended'}
            </h3>
            <p className="mt-2 text-xs">
              {route.distance_miles.toFixed(1)} mi ·{' '}
              {Math.round(route.duration_seconds / 60)} min
            </p>
            <p className="mt-1 text-xs">
              {departure ? `${time(departure)} → ` : 'Arrival: '}
              {time(route.arrival_time)} · {timeZone}
            </p>
            {onSelect && (
              <button
                type="button"
                onClick={() => onSelect(route.id)}
                className="mt-2 min-h-11 rounded-lg px-2 text-xs text-blue-700 underline focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                Show alternative {String.fromCharCode(65 + route.provider_index)} on map
              </button>
            )}
            {route.ineligibility_reasons?.map((reason) => (
              <p key={reason.code} className="mt-1 text-sm text-amber-950">
                {reason.code === 'NO_TRAVEL_CONDITION'
                  ? 'No Travel condition'
                  : 'Incomplete weather data'}{' '}
                at checkpoint {reason.checkpoint_index}.
              </p>
            ))}
            {route.summary && (
              <>
                <div
                  className="mt-3 flex h-3 overflow-hidden rounded-full"
                  aria-hidden="true"
                >
                  {(Object.keys(riskMetadata) as RiskLevel[]).map((level) => (
                    <span
                      key={level}
                      style={{
                        width: `${(route.summary!.risk_miles[level] / route.distance_miles) * 100}%`,
                        backgroundColor: riskMetadata[level].color,
                      }}
                    />
                  ))}
                </div>
                <dl className="mt-2 grid grid-cols-2 gap-2 text-xs">
                  {(Object.keys(riskMetadata) as RiskLevel[]).map((level) => (
                    <div key={level}>
                      <dt>
                        {riskMetadata[level].symbol} {riskMetadata[level].label}
                      </dt>
                      <dd className="font-semibold tabular-nums">
                        {route.summary!.risk_miles[level].toFixed(2)} mi
                      </dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs">
                  {route.summary.data_coverage_ratio < 1
                    ? 'Partial average'
                    : 'Average risk'}
                  :{' '}
                  {route.summary.average_risk_score === null
                    ? 'No data'
                    : route.summary.average_risk_score.toFixed(3)}{' '}
                  · Known-risk miles:{' '}
                  {(route.summary.data_coverage_ratio * 100).toFixed(1)}% · Maximum:{' '}
                  {route.summary.max_risk_level
                    ? riskMetadata[route.summary.max_risk_level].label
                    : 'No data'}
                </p>
              </>
            )}
          </article>
        ))}
      </div>
    </section>
  );
}
