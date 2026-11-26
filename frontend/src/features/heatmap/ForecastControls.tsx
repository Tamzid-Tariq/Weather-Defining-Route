import { useSyncExternalStore } from 'react';
import type { Heatmap, RiskLevel } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';
import type { ForecastStore } from './forecast';

export default function ForecastControls({
  heatmap,
  store,
  timeZone,
}: {
  heatmap: Heatmap;
  store: ForecastStore;
  timeZone: string;
}) {
  const hour = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const stamp = new Intl.DateTimeFormat('en-US', {
    timeZone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'longOffset',
  }).format(new Date(Date.parse(heatmap.reference_time) + hour * 3600000));
  const counts = Object.fromEntries(
    Object.keys(riskMetadata).map((level) => [
      level,
      heatmap.risk_grid[hour].filter((code) => code === level).length,
    ]),
  );
  return (
    <section
      aria-label="Corridor forecast controls"
      className="mt-3 space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs"
    >
      <label className="block text-sm font-semibold" htmlFor="forecast-hours">
        Forecast hours after departure
      </label>
      <input
        id="forecast-hours"
        type="range"
        min="0"
        max="48"
        step="1"
        value={hour}
        aria-valuetext={`+${hour} hours, ${stamp}, ${timeZone}`}
        onChange={(event) => store.setHour(Number(event.target.value))}
        onKeyDown={(event) => {
          const values: Record<string, number> = {
            PageUp: hour + 6,
            PageDown: hour - 6,
            Home: 0,
            End: 48,
          };
          if (event.key in values) {
            event.preventDefault();
            store.setHour(values[event.key]);
          }
        }}
        className="min-h-11 w-full accent-blue-600 focus-visible:ring-2 focus-visible:ring-blue-600"
      />
      <p role="status">
        +{hour} h · {stamp} · {timeZone}
        {hour === 0 ? ' · Departure' : ''}
      </p>
      <p className="font-semibold">
        Sampled weather-risk areas — approximate, not a continuous forecast
      </p>
      <p>
        25-mile corridor buffer · {heatmap.cell_width_miles}-mile cells ·{' '}
        {heatmap.cells.length} sampled areas
      </p>
      <p>
        Shows sampled conditions across the whole corridor at this time, not where the
        truck will be. Trip recommendations use weather at each checkpoint ETA.
      </p>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {(Object.keys(riskMetadata) as RiskLevel[]).map((level) => (
          <div key={level}>
            <dt>
              {riskMetadata[level].symbol} {riskMetadata[level].label}
            </dt>
            <dd>{counts[level]} cells</dd>
          </div>
        ))}
      </dl>
      {counts.unknown === heatmap.cells.length && (
        <p role="status" className="font-semibold">
          No forecast weather is available at this hour. No data is not safe weather.
        </p>
      )}
      <details>
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">
          Forecast cell details
        </summary>
        <div
          role="region"
          aria-label="Forecast cell list"
          tabIndex={0}
          className="max-h-64 overflow-auto"
        >
          <table className="w-full text-left">
            <caption className="sr-only">Forecast cells at +{hour} hours</caption>
            <thead>
              <tr>
                <th className="p-2">Cell</th>
                <th className="p-2">Longitude, latitude</th>
                <th className="p-2">Risk</th>
              </tr>
            </thead>
            <tbody>
              {heatmap.cells.map((cell, index) => (
                <tr key={cell.id}>
                  <th scope="row" className="p-2 font-normal">
                    {index + 1}
                  </th>
                  <td className="p-2">
                    {cell.center.map((n) => n.toFixed(3)).join(', ')}
                  </td>
                  <td className="p-2">
                    {riskMetadata[heatmap.risk_grid[hour][index]].label}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
