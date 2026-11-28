import {
  formatDuration,
  formatTripTime,
  formatTripDate,
} from '../../domain/presentation';
import { lazy, Suspense, useEffect, useRef, useState, useMemo } from 'react';
import { recommendedRoute, type RoutePreview } from '../../api/preview';
import AssessmentSummary, { recommendationText } from '../results/AssessmentSummary';
import RiskLegend from '../results/RiskLegend';
import { routeColors } from '../../domain/routeIdentity';
import { riskMetadata } from '../../domain/risk';
import CheckpointDetails from '../results/CheckpointDetails';
import RouteComparison from '../results/RouteComparison';
import RouteWarnings from '../results/RouteWarnings';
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
  mapFirst = false,
}: {
  preview: RoutePreview;
  stale: boolean;
  timeZone: string;
  mapTarget?: HTMLElement | null;
  mapFirst?: boolean;
}) {
  const defaultId = preview.recommendation
    ? recommendedRoute(preview.recommendation, preview.routes)?.id
    : undefined;
  const defaultIndex = Math.max(
    0,
    preview.routes.findIndex((route) => route.id === defaultId),
  );
  const [selected, setSelected] = useState(defaultIndex);
  const [checkpoint, setCheckpoint] = useState<number | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [snap, setSnap] = useState<'half' | 'full'>('half');
  const [mapMode, setMapMode] = useState<'trip' | 'forecast'>('trip');
  const compactHeading = useRef<HTMLHeadingElement>(null);
  const detailsButton = useRef<HTMLButtonElement>(null);
  const detailsPanel = useRef<HTMLElement>(null);
  const restoreDetailsFocus = useRef(false);
  const closeDetails = () => {
    restoreDetailsFocus.current = true;
    setDetailsOpen(false);
  };
  useEffect(() => {
    if (detailsOpen) heading.current?.focus();
    else if (restoreDetailsFocus.current) {
      detailsButton.current?.focus();
      restoreDetailsFocus.current = false;
    }
  }, [detailsOpen]);
  const forecastStore = useMemo(createForecastStore, [preview]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    setSelected(defaultIndex);
    setCheckpoint(null);
    setDetailsOpen(false);
    setMapMode('trip');
    if (!mapFirst)
      (document.getElementById('recommendation-heading') ?? heading.current)?.focus();
    else {
      const frame = requestAnimationFrame(() => compactHeading.current?.focus());
      return () => cancelAnimationFrame(frame);
    }
  }, [preview, defaultIndex, mapFirst, mapTarget]);
  const selectRoute = (id: string) => {
    setCheckpoint(null);
    setSelected(
      Math.max(
        0,
        preview.routes.findIndex((item) => item.id === id),
      ),
    );
  };
  const recommendation = preview.recommendation;
  const recommended = recommendation
    ? recommendedRoute(recommendation, preview.routes)
    : undefined;
  const reason = recommendation
    ? recommendationText(recommendation, preview.routes)
    : 'No weather assessment. No route is recommended here.';
  const providerLabel = `${preview.provider_mode === 'mock' ? 'Mock mode · Fictional sample routes' : 'Live mode · Routing by TomTom'} · ${preview.assessment === 'performed' ? 'Weather at checkpoint ETAs' : 'No weather assessment'}`;
  const route = preview.routes[selected] ?? preview.routes[0];
  const time = (value: string) => formatTripTime(value, timeZone);
  const checkpointDates =
    route?.checkpoints.map((point) => formatTripDate(point.eta, timeZone)) ?? [];
  const forecastFallback = preview.heatmap ? (
    <ForecastControls
      heatmap={preview.heatmap}
      store={forecastStore}
      timeZone={timeZone}
      compact={mapFirst}
    />
  ) : null;
  const fallbackModes = preview.heatmap && (
    <div
      className="map-mode flex gap-2 rounded-xl border border-slate-300 bg-white p-1"
      role="group"
      aria-label="Map weather mode"
    >
      {(['trip', 'forecast'] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          className="secondary-action"
          aria-pressed={mapMode === mode}
          onClick={() => setMapMode(mode)}
        >
          {mode === 'trip' ? 'Trip risk' : 'Forecast heatmap'}
        </button>
      ))}
    </div>
  );
  const mapContent = preview.routes.length > 0 && (
    <MapBoundary
      key={preview.routes[0].arrival_time}
      fallback={
        <>
          {fallbackModes}
          {forecastFallback}
        </>
      }
    >
      {typeof WebGL2RenderingContext !== 'undefined' ? (
        <Suspense fallback={<p role="status">Loading route map…</p>}>
          <RouteMap
            mapFirst={mapFirst}
            onModeChange={(mode) => {
              setMapMode(mode);
              if (mode === 'forecast') setDetailsOpen(false);
            }}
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
          {fallbackModes}
        </>
      )}
    </MapBoundary>
  );
  const compactContent = mapFirst && (
    <>
      {mapMode === 'trip' && (
        <div className="map-risk-legend">
          <RiskLegend />
        </div>
      )}
      <div className="map-notices">
        <p className="provider-badge">{providerLabel}</p>
        <RouteWarnings preview={preview} />
        {stale && (
          <p role="status" className="stale-notice">
            Out of date — analyze again.
          </p>
        )}
      </div>
      <section
        className="compact-results"
        data-mode={mapMode}
        data-details-open={detailsOpen}
        aria-label="Route choices"
      >
        <div className="compact-title-row">
          <div>
            <h3
              ref={compactHeading}
              tabIndex={-1}
              hidden={detailsOpen}
              className="font-semibold outline-offset-4"
            >
              Weather recommendation
            </h3>
            <p className="compact-verdict">
              {recommended
                ? `Route ${String.fromCharCode(65 + recommended.provider_index)} recommended · ${formatDuration(recommended.duration_seconds)}`
                : preview.assessment === 'not_performed'
                  ? 'Route preview'
                  : recommendation?.status === 'no_routes'
                    ? 'No routes were returned for this trip. Try different locations.'
                    : recommendation?.status === 'no_eligible_route'
                      ? 'No route recommended · No Travel'
                      : recommendation?.status === 'insufficient_data'
                        ? 'No route recommended · Incomplete weather'
                        : 'Inconsistent assessment · No recommendation'}
            </p>
          </div>
          <button
            ref={detailsButton}
            type="button"
            aria-controls="route-details-panel"
            aria-expanded={detailsOpen}
            className="secondary-action"
            onClick={() => {
              if (detailsOpen) closeDetails();
              else {
                setSnap('half');
                setDetailsOpen(true);
              }
            }}
          >
            Details
          </button>
        </div>
        {!detailsOpen && mapMode === 'trip' && preview.routes.length > 0 && (
          <p className="compact-reason">{reason}</p>
        )}
        <div
          role="group"
          aria-label="Select preview route"
          className="route-choice-chips"
        >
          {preview.routes.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={item.id === route?.id}
              onClick={() => selectRoute(item.id)}
            >
              <span
                aria-hidden="true"
                className="identity-dot"
                style={{
                  backgroundColor:
                    routeColors[item.provider_index % routeColors.length],
                }}
              >
                {String.fromCharCode(65 + item.provider_index)}
              </span>
              <span className="route-choice-label">
                Route {String.fromCharCode(65 + item.provider_index)}
                {item.id === recommended?.id && (
                  <span className="recommended-marker" title="Recommended route">
                    <span aria-hidden="true">✓</span>
                    <span className="sr-only"> Recommended</span>
                  </span>
                )}
                <span className="route-choice-duration block text-xs font-normal">
                  {formatDuration(item.duration_seconds)}
                </span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </>
  );
  return (
    <>
      {mapFirst && mapTarget && createPortal(compactContent, mapTarget)}
      <section
        ref={detailsPanel}
        id={mapFirst ? 'route-details-panel' : undefined}
        hidden={mapFirst && !detailsOpen}
        data-snap={snap}
        onKeyDown={(event) => {
          if (mapFirst && event.key === 'Escape') {
            event.stopPropagation();
            closeDetails();
          }
        }}
        className={
          mapFirst
            ? 'result-details'
            : 'min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6'
        }
        aria-labelledby="preview-title"
      >
        {mapFirst && (
          <div className="details-toolbar">
            <div className="mobile-snaps" role="group" aria-label="Details height">
              <button type="button" className="snap-button" onClick={closeDetails}>
                Peek
              </button>
              {(['half', 'full'] as const).map((value) => (
                <button
                  type="button"
                  key={value}
                  className="snap-button"
                  aria-pressed={snap === value}
                  onClick={() => setSnap(value)}
                >
                  {value === 'half' ? 'Half' : 'Full'}
                </button>
              ))}
            </div>
            <button type="button" className="secondary-action" onClick={closeDetails}>
              Close details
            </button>
          </div>
        )}
        <h2
          id="preview-title"
          ref={heading}
          tabIndex={-1}
          className="text-xl font-semibold rounded outline-offset-4"
        >
          {preview.assessment === 'performed'
            ? 'Route analysis'
            : 'Routes & checkpoint ETAs'}
        </h2>
        {!mapFirst && (
          <>
            <p className="mt-2 text-sm font-semibold text-slate-900" role="status">
              {preview.provider_mode === 'mock'
                ? 'Mock mode · Fictional sample routes'
                : 'Live mode · Routing by TomTom'}{' '}
              ·{' '}
              {preview.assessment === 'performed'
                ? 'Weather at checkpoint ETAs'
                : 'No weather assessment'}
            </p>
            <p className="mt-2 text-xs leading-5 text-slate-600">
              Continuous driving only. Provider defaults do not guarantee vehicle
              clearance or legal payload.{' '}
              {preview.assessment === 'not_performed'
                ? 'No route is recommended here.'
                : preview.provider_mode === 'mock'
                  ? 'Weather values are fictional samples for development.'
                  : 'Weather data is normalized from Open-Meteo; hourly precipitation is a proxy for intensity.'}
            </p>
            <RouteWarnings preview={preview} />
          </>
        )}
        {!mapFirst && stale && (
          <p
            role="status"
            className="mt-3 rounded-lg bg-slate-50 p-3 text-sm text-slate-900"
          >
            Out of date — preview again to use your edited trip.
          </p>
        )}
        {mapTarget
          ? createPortal(mapContent, mapTarget)
          : !mapFirst
            ? mapContent
            : null}
        {preview.assessment === 'performed' && preview.recommendation && (
          <>
            <AssessmentSummary
              routes={preview.routes}
              recommendation={preview.recommendation}
              timeZone={timeZone}
              departure={preview.request?.departure_time}
              compactContext={mapFirst}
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
          !mapFirst && (
            <p className="mt-4" role="status">
              No routes were returned for this trip. Try different locations.
            </p>
          )
        ) : (
          <>
            {preview.routes.length < 3 &&
              !preview.warnings.includes('FEWER_ROUTES_THAN_REQUESTED') && (
                <p className="mt-3 text-sm">
                  Only {preview.routes.length} route(s) available for this trip.
                </p>
              )}
            {!mapFirst && (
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
                    className="min-h-12 rounded-xl border border-slate-300 px-4 py-2 text-left text-sm aria-pressed:border-slate-700 aria-pressed:bg-slate-100 focus-visible:ring-2 focus-visible:ring-slate-600"
                  >
                    <span className="block font-semibold">
                      Route {String.fromCharCode(65 + item.provider_index)}
                    </span>
                    {item.distance_miles.toFixed(1)} mi ·{' '}
                    {formatDuration(item.duration_seconds)}
                  </button>
                ))}
              </div>
            )}
            <p className="mt-4 text-sm">
              Arrival: {formatTripDate(route.arrival_time, timeZone)}{' '}
              {time(route.arrival_time)} · {route.checkpoints.length} checkpoints
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {!mapFirst && <>ETA timezone: {timeZone}. </>}
              {route.eta_method === 'provider_profile'
                ? 'Calculated from provider cumulative travel times.'
                : 'Approximate ETA: travel time distributed by distance.'}
            </p>
            {!mapFirst && preview.assessment === 'performed' && (
              <p className="mt-2 text-xs">
                {Object.values(riskMetadata)
                  .map((value) => `${value.symbol} ${value.label}`)
                  .join(' · ')}{' '}
                · No data zones use dashed gray lines.
              </p>
            )}
            {route.warnings.includes('GEOMETRY_DISTANCE_MISMATCH') && (
              <p className="mt-2 text-sm text-slate-900">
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
                  Route {String.fromCharCode(65 + route.provider_index)} checkpoint
                  ETAs.
                  {preview.assessment === 'not_performed'
                    ? 'No weather assessment.'
                    : 'Weather and risk at each ETA.'}
                </caption>
                <thead className="sticky top-0 z-10 bg-slate-50">
                  <tr>
                    <th className="p-3">Distance mi</th>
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
                  {route.checkpoints.map((point, index) => (
                    <tr
                      key={point.index}
                      data-risk={point.risk?.level ?? 'unknown'}
                      className="border-t border-slate-100 text-slate-900"
                      style={{
                        backgroundColor:
                          point.risk?.level && point.risk.level !== 'low'
                            ? `${riskMetadata[point.risk.level].color}18`
                            : undefined,
                      }}
                    >
                      <td className="p-3">
                        <button
                          type="button"
                          aria-label={`Inspect checkpoint ${point.index}`}
                          aria-pressed={checkpoint === point.index}
                          onClick={() => setCheckpoint(point.index)}
                          className="min-h-11 rounded-lg px-2 text-slate-700 underline focus-visible:ring-2 focus-visible:ring-slate-600"
                        >
                          {point.distance_miles.toFixed(1)}
                        </button>
                      </td>
                      <td className="p-3">
                        <time
                          dateTime={point.eta}
                          title={`${checkpointDates[index]} ${time(point.eta)} (${timeZone})`}
                        >
                          {(index === 0 ||
                            checkpointDates[index] !== checkpointDates[index - 1]) && (
                            <span className="checkpoint-date block text-xs font-medium text-slate-600">
                              {checkpointDates[index]}
                            </span>
                          )}
                          {time(point.eta)}
                        </time>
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
                            {point.risk?.data_status !== 'ok'
                              ? ' · Incomplete data'
                              : ''}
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
      </section>
    </>
  );
}
