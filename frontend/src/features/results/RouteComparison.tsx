import { isEligibleForRecommendation, type PreviewRoute } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';

export function routeStatus(route: PreviewRoute): string {
  if (isEligibleForRecommendation(route))
    return route.rank === 1 ? 'Recommended' : 'Eligible';
  return route.ineligibility_reasons?.some(
    (reason) => reason.code === 'NO_TRAVEL_CONDITION',
  )
    ? 'Not recommended: No Travel condition'
    : 'Not recommended: incomplete weather data';
}

export default function RouteComparison({
  routes,
  selectedId,
  onSelect,
  timeZone,
}: {
  routes: PreviewRoute[];
  selectedId: string;
  onSelect: (id: string) => void;
  timeZone: string;
}) {
  const ordered = routes.toSorted(
    (a, b) =>
      (a.rank ?? Infinity) - (b.rank ?? Infinity) ||
      a.provider_index - b.provider_index,
  );
  return (
    <div
      role="region"
      aria-label="Route comparison"
      tabIndex={0}
      className="mt-4 overflow-auto rounded-xl border border-slate-200 focus-visible:ring-2 focus-visible:ring-blue-600"
    >
      <table className="w-full text-left text-xs tabular-nums">
        <caption className="p-3 text-left text-sm font-semibold">
          Route comparison
        </caption>
        <thead className="bg-slate-50">
          <tr>
            {[
              'Route',
              'Distance',
              'Duration',
              'Arrival',
              'Severe mi',
              'High mi',
              'Avg risk',
              'Max level',
              'Known-risk miles',
              'Status',
            ].map((label) => (
              <th key={label} scope="col" className="whitespace-nowrap p-3">
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ordered.map((route) => (
            <tr key={route.id} className="border-t border-slate-100">
              <th scope="row" className="sticky left-0 bg-white p-2">
                <button
                  type="button"
                  aria-label={`Choose alternative ${String.fromCharCode(65 + route.provider_index)}`}
                  aria-pressed={route.id === selectedId}
                  onClick={() => onSelect(route.id)}
                  className="min-h-11 min-w-11 rounded-lg px-3 text-blue-700 underline aria-pressed:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600"
                >
                  {String.fromCharCode(65 + route.provider_index)}
                </button>
              </th>
              <td className="p-3">{route.distance_miles.toFixed(1)} mi</td>
              <td className="p-3">{Math.round(route.duration_seconds / 60)} min</td>
              <td className="min-w-40 p-3">
                {new Intl.DateTimeFormat('en-US', {
                  timeZone,
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                  timeZoneName: 'longOffset',
                }).format(new Date(route.arrival_time))}
              </td>
              <td className="p-3">
                {route.summary?.risk_miles.severe.toFixed(2) ?? 'No data'}
              </td>
              <td className="p-3">
                {route.summary?.risk_miles.high.toFixed(2) ?? 'No data'}
              </td>
              <td className="p-3">
                {route.summary?.average_risk_score?.toFixed(3) ?? 'No data'}
                {route.summary && route.summary.data_coverage_ratio < 1
                  ? ' (partial)'
                  : ''}
              </td>
              <td className="p-3">
                {route.summary?.max_risk_level
                  ? riskMetadata[route.summary.max_risk_level].label
                  : 'No data'}
              </td>
              <td className="p-3">
                {route.summary
                  ? `${(route.summary.data_coverage_ratio * 100).toFixed(1)}%`
                  : 'No data'}
              </td>
              <td className="min-w-44 p-3">{routeStatus(route)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
