import { routeColors } from '../../domain/routeIdentity';
import {
  formatDuration,
  formatTripTime,
  formatTripDate,
  formatAverageRisk,
  formatModerateDifference,
} from '../../domain/presentation';
import {
  isEligibleForRecommendation,
  recommendedRoute,
  type PreviewRoute,
  type Recommendation,
  type RiskLevel,
} from '../../api/preview';
import { riskMetadata } from '../../domain/risk';
import RiskMilesBar from './RiskMilesBar';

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
  if (!recommendedRoute(result, routes))
    return 'The assessment is inconsistent. No recommendation is available. Please analyze routes again.';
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
  compactContext = false,
}: {
  routes: PreviewRoute[];
  recommendation: Recommendation;
  onSelect?: (id: string) => void;
  timeZone?: string;
  departure?: string;
  compactContext?: boolean;
}) {
  const recommended = recommendedRoute(recommendation, routes);
  const fastest = routes
    .filter(isEligibleForRecommendation)
    .toSorted((a, b) => a.duration_seconds - b.duration_seconds)[0];
  const time = (value: string) => formatTripTime(value, timeZone);
  const fastestDuration = Math.min(...routes.map((route) => route.duration_seconds));
  const compared =
    recommended && recommendation.comparison
      ? recommendation.deciding_criterion === 'duration'
        ? [
            formatDuration(recommendation.comparison.recommended_value),
            formatDuration(recommendation.comparison.runner_up_value),
          ]
        : recommendation.deciding_criterion === 'average_risk'
          ? [
              formatAverageRisk(recommendation.comparison.recommended_value),
              formatAverageRisk(recommendation.comparison.runner_up_value),
            ]
          : comparisonValues(
              recommendation.comparison.recommended_value,
              recommendation.comparison.runner_up_value,
            )
      : null;
  const reason = recommendationText(recommendation, routes);
  const reasonWithValues =
    recommended && compared && recommendation.comparison
      ? `${reason.slice(0, -1)} (${compared[0]} vs ${compared[1]}${['severe_miles', 'high_miles'].includes(recommendation.deciding_criterion ?? '') ? ' mi' : ''} on ${routeName(recommendation.comparison.runner_up_route_id, routes)}).`
      : reason;
  const reference =
    recommended && fastest?.id !== recommended.id
      ? fastest
      : routes.find(
          (route) => route.id === recommendation.comparison?.runner_up_route_id,
        );
  const travelComparison =
    recommended && reference
      ? `${routeName(recommended.id, routes)} ${formatDuration(recommended.duration_seconds)} vs ${routeName(reference.id, routes)} ${formatDuration(reference.duration_seconds)}${reference.id === fastest?.id ? ' (fastest eligible)' : ''}${fastest?.id !== recommended.id && recommended.summary && fastest?.summary ? ` · ${formatModerateDifference(recommended.summary.risk_miles.moderate, fastest.summary.risk_miles.moderate)}` : ' · Fastest eligible route'}`
      : recommended
        ? `Travel time: ${formatDuration(recommended.duration_seconds)}`
        : null;
  return (
    <section
      aria-label="Weather recommendation and risk distances"
      className="mt-4 space-y-4"
    >
      <div
        role="status"
        className="recommendation-banner rounded-xl border border-slate-300 bg-slate-100 p-4 text-sm text-slate-900"
      >
        <h3
          id="recommendation-heading"
          tabIndex={-1}
          className="font-semibold focus-visible:ring-2 focus-visible:ring-slate-600"
        >
          Weather recommendation
        </h3>
        <p className="recommendation-reason mt-1">{reasonWithValues}</p>
        {travelComparison && (
          <p className="travel-comparison mt-2 font-medium">{travelComparison}</p>
        )}
        {recommended && onSelect && (
          <button
            type="button"
            onClick={() => onSelect(recommended.id)}
            className="mt-3 min-h-11 rounded-lg border border-slate-300 bg-white px-3 focus-visible:ring-2 focus-visible:ring-slate-600"
          >
            Show recommended route on map
          </button>
        )}
      </div>
      {recommended && recommendation.deciding_criterion === 'average_risk' && (
        <p className="text-xs text-slate-600">
          Displayed averages are rounded; route order uses the full precision.
        </p>
      )}
      {!compactContext && (
        <p className="text-xs text-slate-600">
          Weather decision support only. This does not certify safe or legally permitted
          travel.
        </p>
      )}
      {!compactContext && (
        <p className="text-xs text-slate-600">Trip times · {timeZone}</p>
      )}
      <p className="average-risk-scale text-xs text-slate-600">
        Average risk scale: 0 Low, 1 Moderate, 2 High, 3 Severe, 4 No Travel. Missing
        data is excluded from the average.
      </p>
      <div className="grid gap-3">
        {routes.map((route) => (
          <article
            key={route.id}
            data-recommended={route.id === recommended?.id}
            className={`rounded-xl p-3 text-sm ${route.id === recommended?.id ? 'border-2 border-slate-900' : 'border border-slate-200'}`}
          >
            <h3 className="font-semibold">
              Route{' '}
              <span
                className="route-identity inline-flex size-6 items-center justify-center rounded-md text-xs font-bold text-white"
                style={{
                  backgroundColor:
                    routeColors[route.provider_index % routeColors.length],
                }}
              >
                {String.fromCharCode(65 + route.provider_index)}
              </span>{' '}
              <span
                className={`status-chip inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs ${route.id === recommended?.id ? 'bg-slate-900 font-semibold text-white' : 'bg-slate-100 text-slate-700'}`}
              >
                <span aria-hidden="true">
                  {route.id === recommended?.id
                    ? '✓'
                    : isEligibleForRecommendation(route)
                      ? '○'
                      : '!'}
                </span>
                {route.id === recommended?.id
                  ? 'Recommended'
                  : isEligibleForRecommendation(route)
                    ? 'Eligible'
                    : 'Not recommended'}
              </span>
            </h3>
            {route.duration_seconds === fastestDuration && (
              <span className="fastest-chip mt-2 inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600">
                <span aria-hidden="true">↗</span> <span>Fastest</span>
              </span>
            )}
            <p className="mt-2 text-xs">
              {route.distance_miles.toFixed(1)} mi ·{' '}
              {formatDuration(route.duration_seconds)}
            </p>
            <p
              className="mt-1 text-xs"
              title={`${departure ? formatTripDate(departure, timeZone) : ''} to ${formatTripDate(route.arrival_time, timeZone)}`}
            >
              {departure ? `${time(departure)} → ` : 'Arrival: '}
              {time(route.arrival_time)}
              {departure &&
                formatTripDate(departure, timeZone) !==
                  formatTripDate(route.arrival_time, timeZone) && (
                  <span className="block text-slate-600">
                    Arrival {formatTripDate(route.arrival_time, timeZone)}
                  </span>
                )}
            </p>
            {onSelect && (
              <button
                type="button"
                onClick={() => onSelect(route.id)}
                className="mt-2 min-h-11 rounded-lg px-2 text-xs text-slate-700 underline focus-visible:ring-2 focus-visible:ring-slate-600"
              >
                Show alternative {String.fromCharCode(65 + route.provider_index)} on map
              </button>
            )}
            {route.ineligibility_reasons?.map((reason) => (
              <p key={reason.code} className="mt-1 text-sm text-slate-950">
                {reason.code === 'NO_TRAVEL_CONDITION'
                  ? 'No Travel condition'
                  : 'Incomplete weather data'}{' '}
                at checkpoint {reason.checkpoint_index}.
              </p>
            ))}
            {route.summary && (
              <>
                <RiskMilesBar
                  summary={route.summary}
                  distanceMiles={route.distance_miles}
                />
                <dl className="mt-2 flex flex-wrap gap-2 text-xs">
                  {(Object.keys(riskMetadata) as RiskLevel[])
                    .filter((level) => route.summary!.risk_miles[level] > 0)
                    .map((level) => (
                      <div
                        key={level}
                        style={{
                          backgroundColor: `${riskMetadata[level].color}18`,
                          borderColor: `${riskMetadata[level].color}60`,
                        }}
                        className="risk-chip flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-1"
                      >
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
                    ? 'Partial average risk (0–4)'
                    : 'Average risk (0–4)'}
                  : {formatAverageRisk(route.summary.average_risk_score)} · Miles with
                  known risk:{' '}
                  {(route.summary.data_coverage_ratio * 100).toLocaleString('en-US', {
                    maximumFractionDigits: 1,
                  })}
                  % · Highest risk:{' '}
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
