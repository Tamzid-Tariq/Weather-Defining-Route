import { useEffect, useReducer, useRef, useState } from 'react';
import { ApiError, previewRoutes, type Place, type RoutePreview } from '../api/preview';
import { analyzeRoutes } from '../api/analysis';
import LocationSearch from '../features/planner/LocationSearch';
import RoutePreviewResults from '../features/planner/RoutePreviewResults';
import AnalysisPending from '../features/planner/AnalysisPending';
import TripDetailsForm, { type TripField } from '../features/planner/TripDetailsForm';
import {
  cargoError,
  formattedCargo,
  nextFullHour,
  parseCargoWeight,
  validateDeparture,
  type TripDetailsValues,
} from '../features/planner/tripDetails';

interface FormState {
  origin: Place | null;
  destination: Place | null;
  version: number;
  resultVersion: number;
  preview: RoutePreview | null;
  pending: boolean;
  error: string | null;
  requestAction: 'analysis' | 'preview';
  requestId: string | null;
  serverErrors: Record<string, unknown>;
  values: TripDetailsValues;
  touched: { departure: boolean; cargoWeight: boolean };
  checkedAtMs: number;
}

type Action =
  | { type: 'location'; field: 'origin' | 'destination'; place: Place | null }
  | { type: 'swap' }
  | { type: 'start'; requestAction: 'analysis' | 'preview' }
  | { type: 'success'; preview: RoutePreview; version: number }
  | {
      type: 'failure';
      message: string;
      details: Record<string, unknown>;
      version: number;
      requestId: string | null;
    }
  | { type: 'change'; field: TripField; value: string; nowMs: number }
  | { type: 'blur'; field: TripField; nowMs: number }
  | { type: 'cargo-focus' }
  | { type: 'validate'; nowMs: number };

function reducer(state: FormState, action: Action): FormState {
  if (action.type === 'location')
    return {
      ...state,
      [action.field]: action.place,
      version: state.version + 1,
      serverErrors: {},
    };
  if (action.type === 'swap')
    return {
      ...state,
      origin: state.destination,
      destination: state.origin,
      version: state.version + 1,
      serverErrors: {},
    };
  if (action.type === 'start')
    return {
      ...state,
      pending: true,
      error: null,
      requestId: null,
      requestAction: action.requestAction,
      serverErrors: {},
    };
  if (action.type === 'success')
    return {
      ...state,
      pending: false,
      preview: action.preview,
      resultVersion: action.version,
    };
  if (action.type === 'failure')
    return {
      ...state,
      pending: false,
      error:
        action.version === state.version
          ? action.message
          : 'The earlier request failed after the trip was edited. Submit your updated trip to try again.',
      serverErrors: action.version === state.version ? action.details : {},
      requestId: action.requestId,
    };
  if (action.type === 'cargo-focus') {
    const pounds = parseCargoWeight(state.values.cargoWeight);
    return {
      ...state,
      values: {
        ...state.values,
        cargoWeight: pounds === null ? state.values.cargoWeight : String(pounds),
      },
    };
  }
  if (action.type === 'change') {
    return {
      ...state,
      version: state.version + 1,
      serverErrors: {},
      checkedAtMs: action.nowMs,
      values: {
        ...state.values,
        [action.field]: action.value,
        ...(action.field === 'departure' ? { utcOffset: '' } : {}),
      },
    };
  }
  return {
    ...state,
    checkedAtMs: action.nowMs,
    touched:
      action.type === 'validate'
        ? { departure: true, cargoWeight: true }
        : {
            ...state.touched,
            [action.field === 'utcOffset' ? 'departure' : action.field]: true,
          },
    values: {
      ...state.values,
      cargoWeight:
        action.type === 'validate' || action.field === 'cargoWeight'
          ? formattedCargo(state.values.cargoWeight)
          : state.values.cargoWeight,
    },
  };
}

const systemNow = () => new Date();

interface Props {
  getNow?: () => Date;
  timeZone?: string;
}

export default function TripPlanner({
  getNow = systemNow,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}: Props) {
  const [providerMode, setProviderMode] = useState<'mock' | 'live' | null>(null);
  const [mapTarget, setMapTarget] = useState<HTMLDivElement | null>(null);
  const [snap, setSnap] = useState<'peek' | 'half' | 'full'>('half');
  const [collapsed, setCollapsed] = useState(false);
  const dragStart = useRef<number | null>(null);
  const dragged = useRef(false);
  const changeSnap = (direction: number) => {
    const values = ['peek', 'half', 'full'] as const;
    setSnap(values[Math.max(0, Math.min(2, values.indexOf(snap) + direction))]);
  };
  const [state, dispatch] = useReducer(
    reducer,
    { now: getNow(), timeZone },
    ({ now, timeZone }): FormState => ({
      origin: null,
      destination: null,
      version: 0,
      resultVersion: -1,
      preview: null,
      pending: false,
      error: null,
      requestAction: 'analysis',
      requestId: null,
      serverErrors: {},
      values: {
        departure: nextFullHour(now, timeZone),
        utcOffset: '',
        cargoWeight: '',
        checkpointInterval: '25',
      },
      touched: { departure: false, cargoWeight: false },
      checkedAtMs: now.getTime(),
    }),
  );
  const departure = validateDeparture(
    state.values.departure,
    timeZone,
    state.values.utcOffset,
    new Date(state.checkedAtMs),
  );
  const activeRequest = useRef<AbortController | null>(null);
  useEffect(() => () => activeRequest.current?.abort(), []);
  const validLocations =
    state.origin &&
    state.destination &&
    state.origin.coordinates.some((n, i) => n !== state.destination?.coordinates[i]);
  const valid = Boolean(
    validLocations &&
    !departure.error &&
    parseCargoWeight(state.values.cargoWeight) !== null,
  );
  const submitPreview = (assessWeather = false) => {
    const now = getNow();
    dispatch({ type: 'validate', nowMs: now.getTime() });
    const checked = validateDeparture(
      state.values.departure,
      timeZone,
      state.values.utcOffset,
      now,
    );
    const cargo = parseCargoWeight(state.values.cargoWeight);
    if (
      !validLocations ||
      !state.origin ||
      !state.destination ||
      !checked.departure ||
      checked.error ||
      cargo === null ||
      state.pending
    )
      return;
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    dispatch({ type: 'start', requestAction: assessWeather ? 'analysis' : 'preview' });
    void (assessWeather ? analyzeRoutes : previewRoutes)(
      {
        origin: { label: state.origin.label, coordinates: state.origin.coordinates },
        destination: {
          label: state.destination.label,
          coordinates: state.destination.coordinates,
        },
        departure_time: checked.departure.iso,
        load_weight_lb: cargo,
        checkpoint_interval_miles: Number(state.values.checkpointInterval),
      },
      controller.signal,
    )
      .then((preview) => {
        if (!controller.signal.aborted && activeRequest.current === controller)
          dispatch({ type: 'success', preview, version: state.version });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && activeRequest.current === controller)
          dispatch({
            type: 'failure',
            message:
              error instanceof Error
                ? error.message
                : 'Preview failed. Please try again.',
            details: error instanceof ApiError ? error.details : {},
            version: state.version,
            requestId: error instanceof ApiError ? error.requestId : null,
          });
      })
      .finally(() => {
        if (activeRequest.current === controller) activeRequest.current = null;
      });
  };
  const serverError = (field: string) => {
    const value = state.serverErrors[field];
    return Array.isArray(value)
      ? value.join(' ')
      : value
        ? 'Check this field and try again.'
        : null;
  };

  return (
    <div className="planner-workspace" data-collapsed={collapsed}>
      <section className="map-pane" aria-label="Trip map workspace" tabIndex={0}>
        <div ref={setMapTarget} className="map-slot" />
        {(!state.preview || state.preview.routes.length === 0) && (
          <div className="empty-map">
            <span aria-hidden="true">↗</span>
            <p>Your route map</p>
            <p className="text-sm text-slate-600">
              Enter a trip to compare routes by weather risk.
            </p>
          </div>
        )}
      </section>
      <aside
        className="planner-sheet"
        data-snap={snap}
        aria-label="Trip planning and results"
      >
        <div className="sheet-controls">
          <div className="mobile-snaps" role="group" aria-label="Panel height">
            <button
              type="button"
              aria-label="Resize trip panel"
              className="sheet-handle"
              onPointerDown={(event) => {
                dragged.current = false;
                dragStart.current = event.clientY;
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerUp={(event) => {
                if (
                  dragStart.current !== null &&
                  Math.abs(event.clientY - dragStart.current) > 25
                ) {
                  dragged.current = true;
                  changeSnap(event.clientY < dragStart.current ? 1 : -1);
                }
                dragStart.current = null;
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                  event.preventDefault();
                  changeSnap(event.key === 'ArrowUp' ? 1 : -1);
                }
              }}
              onClick={() => {
                if (!dragged.current) changeSnap(snap === 'full' ? -2 : 1);
                dragged.current = false;
              }}
            >
              <span />
            </button>
            {(['peek', 'half', 'full'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={snap === value}
                onClick={() => setSnap(value)}
                className="snap-button"
              >
                {value[0].toUpperCase() + value.slice(1)}
              </button>
            ))}
          </div>
          <button
            className="panel-toggle"
            type="button"
            aria-expanded={!collapsed}
            aria-controls="trip-panel-content"
            onClick={() => setCollapsed((value) => !value)}
          >
            {collapsed ? 'Open trip panel' : 'Collapse trip panel'}
          </button>
        </div>
        <div id="trip-panel-content" className="panel-scroll">
          <div className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
            <TripDetailsForm
              assessed={state.preview?.assessment === 'performed'}
              assessmentAction={
                <button
                  type="button"
                  disabled={!valid || state.pending}
                  onClick={() => submitPreview(true)}
                  className="mt-6 min-h-12 w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                >
                  {state.pending && state.requestAction === 'analysis' && (
                    <span
                      aria-hidden="true"
                      className="mr-2 inline-block size-4 animate-spin rounded-full border-2 border-white/50 border-t-white align-middle motion-reduce:animate-none"
                    />
                  )}
                  {state.pending && state.requestAction === 'analysis'
                    ? 'Working…'
                    : 'Analyze routes'}
                </button>
              }
              locations={
                <>
                  <p className="text-xs leading-5 text-slate-600">
                    {providerMode === 'live'
                      ? 'Live place search by TomTom. Select a result to confirm each location.'
                      : 'Mock mode offers Chicago ↔ Detroit sample trips. Live search requires approved provider setup.'}
                  </p>
                  <LocationSearch
                    label="Origin"
                    onProviderMode={setProviderMode}
                    selected={state.origin}
                    error={serverError('origin')}
                    onSelect={(place) =>
                      dispatch({ type: 'location', field: 'origin', place })
                    }
                  />
                  <button
                    type="button"
                    disabled={!state.origin || !state.destination}
                    onClick={() => dispatch({ type: 'swap' })}
                    className="min-h-11 rounded-lg px-3 text-sm font-medium text-blue-700 focus-visible:ring-2 focus-visible:ring-blue-600 disabled:text-slate-400"
                  >
                    Swap origin and destination
                  </button>
                  <LocationSearch
                    label="Destination"
                    onProviderMode={setProviderMode}
                    selected={state.destination}
                    error={
                      serverError('destination') ||
                      (state.origin && state.destination && !validLocations
                        ? 'Choose a destination different from the origin.'
                        : null)
                    }
                    onSelect={(place) =>
                      dispatch({ type: 'location', field: 'destination', place })
                    }
                  />
                </>
              }
              previewAction={
                <>
                  <button
                    type="button"
                    disabled={!valid || state.pending}
                    onClick={() => submitPreview(false)}
                    className="mt-5 min-h-12 w-full rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                  >
                    {state.pending && state.requestAction === 'preview'
                      ? 'Loading preview…'
                      : 'Preview routes & ETAs'}
                  </button>
                  <p className="mt-2 text-xs leading-5 text-slate-600">
                    Route-only preview · No weather assessment. Select both locations to
                    enable.
                  </p>
                  {state.error && (
                    <div role="alert" className="mt-3 text-sm text-red-700">
                      <p>{state.error}</p>
                      {state.requestId && <p>Request ID: {state.requestId}</p>}
                      <button
                        type="button"
                        disabled={!valid || state.pending}
                        onClick={() =>
                          submitPreview(state.requestAction === 'analysis')
                        }
                        className="mt-2 min-h-11 rounded-lg border border-red-300 px-3 font-semibold focus-visible:ring-2 focus-visible:ring-red-700"
                      >
                        Try again:{' '}
                        {state.requestAction === 'analysis'
                          ? 'Analyze routes'
                          : 'Preview routes & ETAs'}
                      </button>
                    </div>
                  )}
                </>
              }
              values={state.values}
              timeZone={timeZone}
              choices={departure.choices}
              errors={{
                departure:
                  serverError('departure_time') ||
                  (state.touched.departure ? departure.error : null),
                cargoWeight:
                  serverError('load_weight_lb') ||
                  (state.touched.cargoWeight
                    ? cargoError(state.values.cargoWeight)
                    : null),
              }}
              onChange={(field, value) =>
                dispatch({ type: 'change', field, value, nowMs: getNow().getTime() })
              }
              onBlur={(field) =>
                dispatch({ type: 'blur', field, nowMs: getNow().getTime() })
              }
              onCargoFocus={() => dispatch({ type: 'cargo-focus' })}
              onValidate={() => submitPreview(true)}
            />
            <p className="mt-7 border-t border-slate-100 pt-5 text-xs leading-5 text-slate-500">
              {providerMode === 'live' || state.preview?.provider_mode === 'live'
                ? 'Local live mode: TomTom routing and Open-Meteo weather. Requests use approved development limits.'
                : 'Default mock mode: No live routing or weather services are connected. Live previews are labelled explicitly.'}
            </p>
          </div>
          {state.pending && <AnalysisPending action={state.requestAction} />}
          {state.preview ? (
            <RoutePreviewResults
              preview={state.preview}
              stale={state.version !== state.resultVersion || Boolean(state.error)}
              timeZone={timeZone}
              mapTarget={mapTarget}
            />
          ) : (
            <section
              className="flex min-h-80 min-w-0 flex-col justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8"
              aria-label="Route results"
            >
              <h2 className="text-xl font-semibold">
                Your routes, with the weather ahead
              </h2>
              <p className="mt-3 max-w-md text-sm leading-6 text-slate-600">
                Select your locations, departure and cargo weight. Analyze routes to
                compare weather at checkpoint arrival times, risk distances and the
                recommendation.
              </p>
              <p className="mt-4 text-xs text-slate-500">
                Route-only preview is also available. Mock results are clearly labelled.
              </p>
            </section>
          )}
        </div>
      </aside>
    </div>
  );
}
