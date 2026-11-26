import { lazy, Suspense, useEffect, useRef, useState, useMemo } from 'react';
import type { RoutePreview } from '../../api/preview';
import AssessmentSummary from '../results/AssessmentSummary';
import { riskMetadata } from '../../domain/risk';
import CheckpointDetails from '../results/CheckpointDetails';
import RouteComparison from '../results/RouteComparison';
import { createForecastStore } from '../heatmap/forecast';
import ForecastControls from '../heatmap/ForecastControls';
import { createPortal } from 'react-dom';
import { Component, type ReactNode } from 'react';

class MapBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div>
        <p role="status">
          Map unavailable. Forecast and route details remain available.
        </p>
        {this.props.fallback}
        <button
          type="button"
          className="min-h-11 rounded-lg border px-3"
          onClick={() => window.location.reload()}
        >
          Reload app to retry map (clears trip)
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}

const RouteMap = lazy(() => import('../map/RouteMap'));

export default function RoutePreviewResults({
  preview,
  stale,
  timeZone,
  mapTarget = null,
}: {
  preview: RoutePreview;
  stale: boolean;
  timeZone: string;
  mapTarget?: HTMLElement | null;
}) {
  const [selected, setSelected] = useState(0);
  const [checkpoint, setCheckpoint] = useState<number | null>(null);
  const forecastStore = useMemo(createForecastStore, [preview]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setSelected(0);
    setCheckpoint(null);
    (document.getElementById('recommendation-heading') ?? heading.current)?.focus();
  }, [preview]);
  const route = preview.routes[selected] ?? preview.routes[0];
  const time = (value: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'longOffset',
    }).format(new Date(value));
  const forecastFallback = preview.heatmap ? (
    <ForecastControls
      heatmap={preview.heatmap}
      store={forecastStore}
      timeZone={timeZone}
    />
  ) : null;
  const mapContent = preview.routes.length > 0 && (
    <MapBoundary key={preview.routes[0].arrival_time} fallback={forecastFallback}>
      {typeof WebGL2RenderingContext !== 'undefined' ? (
        <Suspense fallback={<p role="status">Loading route map…</p>}>
          <RouteMap
            routes={preview.routes}
            selectedId={route.id}
            timeZone={timeZone}
            selectedCheckpoint={checkpoint}
            onCheckpointSelect={setCheckpoint}
            heatmap={preview.heatmap ?? null}
            forecastStore={forecastStore}
            liveBasemap={
              preview.provider_mode === 'live' && preview.map_style === 'openfreemap'
            }
            onSelect={(id) => {
              setCheckpoint(null);
              setSelected(
                Math.max(
                  0,
                  preview.routes.findIndex((item) => item.id === id),
                ),
              );
            }}
          />
        </Suspense>
      ) : (
        <>
          <p role="status" className="text-sm">
            WebGL map unavailable in this environment. All routes and checkpoint values
            remain available below.
          </p>
          {forecastFallback}
        </>
      )}
    </MapBoundary>
  );
  return (
    <section
      className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6"
      aria-labelledby="preview-title"
    >
      <h2
        id="preview-title"
        ref={heading}
        tabIndex={-1}
        className="text-xl font-semibold outline-none focus:ring-2 focus:ring-blue-600"
      >
        Routes &amp; checkpoint ETAs
      </h2>
      <p className="mt-2 text-sm font-semibold text-amber-900" role="status">
        {preview.provider_mode === 'mock'
          ? 'Mock mode · Fictional sample routes'
          : 'Live mode · Routing by TomTom'}{' '}
        ·{' '}
        {preview.assessment === 'performed'
          ? 'Weather at checkpoint ETAs'
          : 'No weather assessment'}
      </p>
      <p className="mt-2 text-xs leading-5 text-slate-600">
        Continuous driving only. Provider defaults do not guarantee vehicle clearance or
        legal payload.{' '}
        {preview.assessment === 'not_performed'
          ? 'No route is recommended here.'
          : preview.provider_mode === 'mock'
            ? 'Weather values are fictional samples for development.'
            : 'Weather data is normalized from Open-Meteo; hourly precipitation is a proxy for intensity.'}
      </p>
      {preview.warnings.some((code) => code.startsWith('WEATHER_')) && (
        <p
          role="status"
          className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
        >
          Some weather is unavailable. No data is shown explicitly and incomplete routes
          are excluded from recommendations.
          {preview.warnings.includes('WEATHER_QUOTA_EXHAUSTED')
            ? ' The weather provider quota was reached; retry later.'
            : ''}
        </p>
      )}
      {stale && (
        <p
          role="status"
          className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"
        >
          Out of date — preview again to use your edited trip.
        </p>
      )}
      {mapTarget ? createPortal(mapContent, mapTarget) : mapContent}
      {preview.assessment === 'performed' && preview.recommendation && (
        <>
          <AssessmentSummary
            routes={preview.routes}
            recommendation={preview.recommendation}
            timeZone={timeZone}
            departure={preview.request?.departure_time}
            onSelect={(id) => {
              setCheckpoint(null);
              setSelected(
                Math.max(
                  0,
                  preview.routes.findIndex((item) => item.id === id),
                ),
              );
            }}
          />
          <RouteComparison
            routes={preview.routes}
            selectedId={route?.id ?? ''}
            timeZone={timeZone}
            onSelect={(id) => {
              setCheckpoint(null);
              setSelected(
                Math.max(
                  0,
                  preview.routes.findIndex((item) => item.id === id),
                ),
              );
            }}
          />
        </>
      )}
      {preview.routes.length === 0 ? (
        <p className="mt-4" role="status">
          No routes were returned for this trip. Try different locations.
        </p>
      ) : (
        <>
          {preview.routes.length < 3 && (
            <p className="mt-3 text-sm">
              Only {preview.routes.length} route(s) available for this trip.
            </p>
          )}
          <div
            className="mt-4 flex flex-wrap gap-2"
            role="group"
            aria-label="Select preview route"
          >
            {preview.routes.map((item, index) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={item.id === route.id}
                onClick={() => {
                  setSelected(index);
                  setCheckpoint(null);
                }}
                className="min-h-12 rounded-xl border border-slate-300 px-4 py-2 text-left text-sm aria-pressed:border-blue-600 aria-pressed:bg-blue-50 focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                <span className="block font-semibold">
                  Route {String.fromCharCode(65 + item.provider_index)}
                </span>
                {item.distance_miles.toFixed(1)} mi ·{' '}
                {Math.round(item.duration_seconds / 60)} min
              </button>
            ))}
          </div>
          <p className="mt-4 text-sm">
            Arrival: {time(route.arrival_time)} · {route.checkpoints.length} checkpoints
          </p>
          <p className="mt-1 text-xs text-slate-600">
            ETA timezone: {timeZone}.{' '}
            {route.eta_method === 'provider_profile'
              ? 'Calculated from provider cumulative travel times.'
              : 'Approximate ETA: travel time distributed by distance.'}
          </p>
          {preview.assessment === 'performed' && (
            <p className="mt-2 text-xs">
              {Object.values(riskMetadata)
                .map((value) => `${value.symbol} ${value.label}`)
                .join(' · ')}{' '}
              · No data zones use dashed gray lines.
            </p>
          )}
          {route.warnings.includes('GEOMETRY_DISTANCE_MISMATCH') && (
            <p className="mt-2 text-sm text-amber-900">
              Geometry length differs from provider distance; checkpoint positions are
              scaled.
            </p>
          )}
          <div
            className="mt-3 max-h-80 overflow-auto rounded-xl border border-slate-200"
            tabIndex={0}
            role="region"
            aria-label="Checkpoint distances and ETAs"
          >
            <table className="w-full text-left text-sm tabular-nums">
              <caption className="sr-only">
                Route {String.fromCharCode(65 + route.provider_index)} checkpoint ETAs.
                {preview.assessment === 'not_performed'
                  ? 'No weather assessment.'
                  : 'Weather and risk at each ETA.'}
              </caption>
              <thead className="sticky top-0 bg-slate-50">
                <tr>
                  <th className="p-3">Mile</th>
                  <th className="p-3">ETA</th>
                  {preview.assessment === 'performed' && (
                    <>
                      <th className="p-3">Wind mph</th>
                      <th className="p-3">Rain in/hr</th>
                      <th className="p-3">Snow in/hr</th>
                      <th className="p-3">Risk</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {route.checkpoints.map((point) => (
                  <tr key={point.index} className="border-t border-slate-100">
                    <td className="p-3">
                      <button
                        type="button"
                        aria-label={`Inspect checkpoint ${point.index}`}
                        aria-pressed={checkpoint === point.index}
                        onClick={() => setCheckpoint(point.index)}
                        className="min-h-11 rounded-lg px-2 text-blue-700 underline focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        {point.distance_miles.toFixed(1)}
                      </button>
                    </td>
                    <td className="p-3">
                      {time(point.eta)}
                      {point.index === 0
                        ? ' · Origin'
                        : point.index === route.checkpoints.length - 1
                          ? ' · Destination'
                          : ''}
                    </td>
                    {preview.assessment === 'performed' && (
                      <>
                        <td className="p-3">
                          {point.weather?.wind_mph?.toFixed(1) ?? 'No data'}
                        </td>
                        <td className="p-3">
                          {point.weather?.rain_in_hr?.toFixed(3) ?? 'No data'}
                        </td>
                        <td className="p-3">
                          {point.weather?.snow_in_hr?.toFixed(3) ?? 'No data'}
                        </td>
                        <td className="p-3">
                          {point.risk
                            ? `${riskMetadata[point.risk.level].symbol} ${riskMetadata[point.risk.level].label}`
                            : 'No data'}
                          {point.risk?.data_status !== 'ok' ? ' · Incomplete data' : ''}
                          {point.risk?.load_rule_id
                            ? ` · Load rule ${point.risk.load_rule_id}`
                            : ''}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {checkpoint !== null && route.checkpoints[checkpoint] && (
            <div className="mt-3">
              <CheckpointDetails
                point={route.checkpoints[checkpoint]}
                timeZone={timeZone}
                onClose={() => setCheckpoint(null)}
              />
            </div>
          )}
        </>
      )}
      {preview.provider_mode === 'live' && (
        <p className="mt-4 text-xs text-slate-500">
          Routing and search © TomTom · Weather data by{' '}
          <a className="underline" href="https://open-meteo.com/">
            Open-Meteo.com
          </a>{' '}
          (units converted and classified for this trip). Map attribution remains
          visible on the map.
        </p>
      )}
    </section>
  );
}
