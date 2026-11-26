import { useEffect, useReducer, useRef, useState } from 'react';
import { ApiError, previewRoutes, type Place, type RoutePreview } from '../api/preview';
import { analyzeRoutes } from '../api/analysis';
import LocationSearch from '../features/planner/LocationSearch';
import RoutePreviewResults from '../features/planner/RoutePreviewResults';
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
  serverErrors: Record<string, unknown>;
  values: TripDetailsValues;
  touched: { departure: boolean; cargoWeight: boolean };
  checkedAtMs: number;
}

type Action =
  | { type: 'location'; field: 'origin' | 'destination'; place: Place | null }
  | { type: 'swap' }
  | { type: 'start' }
  | { type: 'success'; preview: RoutePreview; version: number }
  | { type: 'failure'; message: string; details: Record<string, unknown> }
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
    return { ...state, pending: true, error: null, serverErrors: {} };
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
      error: action.message,
      serverErrors: action.details,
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
    dispatch({ type: 'start' });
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
        if (!controller.signal.aborted)
          dispatch({ type: 'success', preview, version: state.version });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          dispatch({
            type: 'failure',
            message:
              error instanceof Error
                ? error.message
                : 'Preview failed. Please try again.',
            details: error instanceof ApiError ? error.details : {},
          });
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
    <div className="grid min-w-0 gap-6 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start">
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
              {state.pending ? 'Working…' : 'Analyze routes'}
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
                {state.pending ? 'Loading preview…' : 'Preview routes & ETAs'}
              </button>
              <p className="mt-2 text-xs leading-5 text-slate-600">
                Route-only preview · No weather assessment. Select both locations to
                enable.
              </p>
              {state.pending && (
                <p role="status" className="mt-3 text-sm text-slate-600">
                  Calculating route alternatives, checkpoints and arrival times…
                </p>
              )}
              {state.error && (
                <p role="alert" className="mt-3 text-sm text-red-700">
                  {state.error} Correct the trip or press Preview routes &amp; ETAs to
                  retry.
                </p>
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
              (state.touched.cargoWeight ? cargoError(state.values.cargoWeight) : null),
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
      {state.preview ? (
        <RoutePreviewResults
          preview={state.preview}
          stale={state.version !== state.resultVersion || Boolean(state.error)}
          timeZone={timeZone}
        />
      ) : (
        <section
          className="flex min-h-80 min-w-0 flex-col justify-center rounded-2xl border border-dashed border-slate-300 bg-white p-8"
          aria-label="Route results"
        >
          <h2 className="text-xl font-semibold">Your routes, with the weather ahead</h2>
          <p className="mt-3 max-w-md text-sm leading-6 text-slate-600">
            Select your locations, departure and cargo weight. Analyze routes to compare
            weather at checkpoint arrival times, risk distances and the recommendation.
          </p>
          <p className="mt-4 text-xs text-slate-500">
            Route-only preview is also available. Mock results are clearly labelled.
          </p>
        </section>
      )}
    </div>
  );
}
