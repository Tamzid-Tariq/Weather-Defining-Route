import { useId, useState, useSyncExternalStore } from 'react';
import type { Heatmap, RiskLevel } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';
import type { ForecastStore } from './forecast';
import RiskLegend from '../results/RiskLegend';
import { formatTripDate, formatTripTime } from '../../domain/presentation';

export default function ForecastControls({
  heatmap,
  store,
  timeZone,
  compact = false,
}: {
  heatmap: Heatmap;
  store: ForecastStore;
  timeZone: string;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const extrasId = useId();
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
  const instant = new Date(
    Date.parse(heatmap.reference_time) + hour * 3600000,
  ).toISOString();
  const previous = new Date(
    Date.parse(heatmap.reference_time) + (hour - 1) * 3600000,
  ).toISOString();
  const shortStamp = `${hour === 0 || formatTripDate(instant, timeZone) !== formatTripDate(previous, timeZone) ? formatTripDate(instant, timeZone) + ' · ' : ''}${formatTripTime(instant, timeZone)}`;
  return (
    <section
      aria-label="Corridor forecast controls"
      data-compact={compact}
      className="forecast-card space-y-2 rounded-xl border border-slate-300 bg-white p-3 text-xs text-slate-900 shadow-lg"
    >
      <label
        className="sr-only text-sm font-semibold sm:not-sr-only sm:block"
        htmlFor="forecast-hours"
      >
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
        className="min-h-11 w-full accent-slate-800 focus-visible:ring-2 focus-visible:ring-slate-600"
      />
      <div className="flex items-start justify-between gap-2">
        <p role="status">
          +{hour} h · {compact ? shortStamp : `${stamp} · ${timeZone}`}
          {hour === 0 ? ' · Departure' : ''}
          {counts.unknown === heatmap.cells.length && (
            <span className="block font-semibold">
              No forecast weather is available at this hour. No data is not safe
              weather.
            </span>
          )}
        </p>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={extrasId}
          aria-label={expanded ? 'Hide forecast legend' : 'Show forecast legend'}
          onClick={() => setExpanded(!expanded)}
          className="forecast-extras-toggle min-h-11 shrink-0 rounded-lg border border-slate-300 px-2 font-semibold sm:hidden"
        >
          Legend {expanded ? '−' : '+'}
        </button>
      </div>
      {compact && <RiskLegend />}
      <div id={extrasId} className="forecast-extras space-y-2" data-expanded={expanded}>
        <dl
          tabIndex={0}
          aria-label="Forecast risk counts"
          className="forecast-legend flex gap-3 overflow-x-auto pb-1"
        >
          {(Object.keys(riskMetadata) as RiskLevel[])
            .filter((level) => counts[level] > 0)
            .map((level) => (
              <div
                key={level}
                style={{ backgroundColor: `${riskMetadata[level].color}18` }}
                className="risk-chip flex shrink-0 items-center gap-1 rounded-md px-2 py-1"
              >
                <dt>
                  {riskMetadata[level].symbol} {riskMetadata[level].label}
                </dt>
                <dd>{counts[level]} cells</dd>
              </div>
            ))}
        </dl>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 font-semibold">
            Forecast cell details
          </summary>
          <p className="font-semibold">
            Sampled weather-risk areas — approximate, not a continuous forecast
          </p>
          <p>
            25-mile corridor buffer · {heatmap.cell_width_miles}-mile cells ·{' '}
            {heatmap.cells.length} sampled areas
          </p>
          <p>
            Shows sampled conditions across the whole corridor at this time, not where
            the truck will be. Trip recommendations use weather at each checkpoint ETA.
          </p>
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
      </div>
    </section>
  );
}
