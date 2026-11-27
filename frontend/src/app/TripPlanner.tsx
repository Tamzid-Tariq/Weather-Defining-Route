import { useEffect, useReducer, useRef, useState } from 'react';
import {
  ApiError,
  previewRoutes,
  type Place,
  type RoutePreview,
  type PreviewTrip,
} from '../api/preview';
import { analyzeRoutes } from '../api/analysis';
import PlannerWizard from '../features/planner/PlannerWizard';
import type { JourneyView } from './navigation';
import RoutePreviewResults from '../features/planner/RoutePreviewResults';
import TripGist from '../features/planner/TripGist';
import AnalysisPending from '../features/planner/AnalysisPending';
import { type TripField } from '../features/planner/TripDetailsForm';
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
  | { type: 'cancel' }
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
  if (action.type === 'cancel') return { ...state, pending: false };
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
  view?: JourneyView;
  onNavigate?: (view: JourneyView, replace?: boolean) => void;
  getNow?: () => Date;
  timeZone?: string;
}

export default function TripPlanner({
  view: externalView,
  onNavigate,
  getNow = systemNow,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone,
}: Props) {
  const [providerMode, setProviderMode] = useState<'mock' | 'live' | null>(null);
  const [localView, setLocalView] = useState<JourneyView>('plan');
  const [mapTarget, setMapTarget] = useState<HTMLDivElement | null>(null);
  const [submittedTrip, setSubmittedTrip] = useState<PreviewTrip | null>(null);
  const view = externalView ?? localView;
  const [step, setStep] = useState(0);
  const [confirmed, setConfirmed] = useState([false, false, false, false, false]);
  const go = (next: JourneyView, replace = false) => {
    setLocalView(next);
    onNavigate?.(next, replace);
  };
  const review = () => {
    setStep(5);
    go('plan');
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
  useEffect(() => {
    if (view !== 'results' && activeRequest.current) {
      activeRequest.current.abort();
      activeRequest.current = null;
      dispatch({ type: 'cancel' });
    }
    if (view === 'plan' && state.preview) setStep(5);
    if (view === 'results' && !state.preview && !state.pending) {
      setLocalView('plan');
      onNavigate?.('plan', true);
    }
  }, [view, onNavigate, state.preview, state.pending]);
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
    go('results');
    dispatch({ type: 'start', requestAction: assessWeather ? 'analysis' : 'preview' });
    const trip: PreviewTrip = {
      origin: { label: state.origin.label, coordinates: state.origin.coordinates },
      destination: {
        label: state.destination.label,
        coordinates: state.destination.coordinates,
      },
      departure_time: checked.departure.iso,
      load_weight_lb: cargo,
      checkpoint_interval_miles: Number(state.values.checkpointInterval),
    };
    setSubmittedTrip(trip);
    void (assessWeather ? analyzeRoutes : previewRoutes)(trip, controller.signal)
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

  const errorContent = state.error && (
    <div
      role="alert"
      className="request-error mt-4 rounded-xl border border-slate-300 bg-white p-4 text-sm"
    >
      <p>{state.error}</p>
      {state.requestId && <p>Request ID: {state.requestId}</p>}
      {Object.keys(state.serverErrors).length > 0 && (
        <button type="button" className="secondary-action mt-2" onClick={review}>
          Review field errors
        </button>
      )}
      <button
        type="button"
        disabled={!valid || state.pending}
        className="secondary-action mt-2"
        onClick={() => submitPreview(state.requestAction === 'analysis')}
      >
        Try again:{' '}
        {state.requestAction === 'analysis'
          ? 'Analyze routes'
          : 'Preview routes & ETAs'}
      </button>
    </div>
  );
  if (view === 'landing') return null;
  return (
    <div className="journey-workspace">
      {view === 'plan' ? (
        <PlannerWizard
          step={step}
          onStep={setStep}
          confirmed={confirmed}
          onConfirm={setConfirmed}
          origin={state.origin}
          destination={state.destination}
          values={state.values}
          timeZone={timeZone}
          choices={departure.choices}
          validSteps={[
            Boolean(state.origin),
            Boolean(validLocations),
            !departure.error,
            parseCargoWeight(state.values.cargoWeight) !== null,
            [10, 25, 50].includes(Number(state.values.checkpointInterval)),
          ]}
          errors={{
            departure:
              serverError('departure_time') ||
              (state.touched.departure ? departure.error : null),
            cargoWeight:
              serverError('load_weight_lb') ||
              (state.touched.cargoWeight ? cargoError(state.values.cargoWeight) : null),
          }}
          locationErrors={{
            origin: serverError('origin'),
            destination:
              serverError('destination') ||
              (state.origin && state.destination && !validLocations
                ? 'Choose a destination different from the origin.'
                : null),
          }}
          onLocation={(field, place) => dispatch({ type: 'location', field, place })}
          onProviderMode={setProviderMode}
          onChange={(field, value) =>
            dispatch({ type: 'change', field, value, nowMs: getNow().getTime() })
          }
          onBlur={(field) =>
            dispatch({ type: 'blur', field, nowMs: getNow().getTime() })
          }
          onCargoFocus={() => dispatch({ type: 'cargo-focus' })}
          onSubmit={submitPreview}
          onSwap={() => dispatch({ type: 'swap' })}
          getNow={getNow}
          pending={state.pending}
          errorContent={errorContent}
          hasResult={Boolean(state.preview)}
        />
      ) : null}
      {view === 'plan' && state.preview && state.version !== state.resultVersion && (
        <p role="status" className="px-6 py-3 text-sm font-semibold">
          Out of date — analyze again.
        </p>
      )}
      <section
        hidden={view !== 'results'}
        className="results-screen"
        data-pending={state.pending}
        aria-label="Trip results"
      >
        <section className="map-pane" aria-label="Trip map workspace">
          <div ref={setMapTarget} className="map-slot" />
        </section>
        <TripGist
          trip={
            state.pending ? submittedTrip : (state.preview?.request ?? submittedTrip)
          }
          timeZone={timeZone}
          onEdit={review}
        />
        {state.pending && (
          <div className="analysis-loading">
            <h2 tabIndex={-1} className="text-xl font-semibold">
              {state.requestAction === 'analysis'
                ? 'Analyzing routes\u2026'
                : 'Previewing routes\u2026'}
            </h2>
            <AnalysisPending action={state.requestAction} />
          </div>
        )}
        {view === 'results' && errorContent && (
          <div className="results-error">{errorContent}</div>
        )}
        {state.preview && (
          <RoutePreviewResults
            mapFirst
            preview={state.preview}
            stale={
              view === 'results' &&
              (state.version !== state.resultVersion ||
                Boolean(state.error) ||
                state.pending)
            }
            timeZone={timeZone}
            mapTarget={mapTarget}
          />
        )}
      </section>
      {providerMode && view === 'plan' && (
        <p className="provider-label">
          {providerMode === 'mock'
            ? 'Mock mode · Fictional sample places'
            : 'Live place search by TomTom'}
        </p>
      )}
    </div>
  );
}
