import { useId, type ReactNode } from 'react';
import type { DepartureChoice, TripDetailsValues } from './tripDetails';

export type TripField = keyof TripDetailsValues;

interface Props {
  fieldsOnly?: boolean;
  activeStep?: number;
  locations?: ReactNode;
  previewAction?: ReactNode;
  assessmentAction?: ReactNode;
  assessed?: boolean;
  values: TripDetailsValues;
  timeZone: string;
  choices: DepartureChoice[];
  errors: { departure: string | null; cargoWeight: string | null };
  onChange: (field: TripField, value: string) => void;
  onBlur: (field: TripField) => void;
  onCargoFocus: () => void;
  onValidate: () => void;
}

const inputClass =
  'mt-2 min-h-12 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 py-3 text-base text-slate-900 shadow-xs outline-none focus:border-slate-700 focus:ring-2 focus:ring-slate-200 aria-invalid:border-slate-600 aria-invalid:focus:ring-slate-100';

export default function TripDetailsForm({
  fieldsOnly = false,
  activeStep,
  locations,
  previewAction,
  assessmentAction,
  assessed = false,
  values,
  timeZone,
  choices,
  errors,
  onChange,
  onBlur,
  onCargoFocus,
  onValidate,
}: Props) {
  const id = useId();
  const departureId = `${id}-departure`;
  const cargoId = `${id}-cargo`;
  const offsetId = `${id}-offset`;
  const offset = values.utcOffset || (choices.length === 1 ? choices[0].offset : '');
  const Root = fieldsOnly ? 'div' : 'form';

  return (
    <Root
      aria-labelledby={fieldsOnly ? undefined : `${id}-title`}
      noValidate={!fieldsOnly || undefined}
      onSubmit={
        fieldsOnly
          ? undefined
          : (event) => {
              event.preventDefault();
              onValidate();
            }
      }
    >
      {!fieldsOnly && (
        <>
          <p className="mb-4 inline-flex rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-800">
            Planning workspace
          </p>
          <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">
            Trip details
          </h2>
          <p className="mt-2 text-sm leading-6 text-slate-600">
            Choose your departure, cargo weight and checkpoint spacing.
          </p>
        </>
      )}

      <div className="mt-6 space-y-5">
        {locations}
        <div className="min-w-0" hidden={fieldsOnly && activeStep !== 2}>
          <label htmlFor={departureId} className="text-sm font-medium text-slate-800">
            Departure date and time
          </label>
          <input
            id={departureId}
            name="departure_time"
            type="datetime-local"
            step="60"
            required
            value={values.departure}
            onChange={(event) => onChange('departure', event.target.value)}
            onBlur={() => onBlur('departure')}
            aria-invalid={Boolean(errors.departure)}
            aria-describedby={`${departureId}-help${errors.departure ? ` ${departureId}-error` : ''}`}
            className={inputClass}
          />
          <p
            id={`${departureId}-help`}
            className="mt-2 text-xs leading-5 text-slate-600"
          >
            Timezone: {timeZone}
            {offset ? ` · UTC${offset}` : ''}.
            <br />
            Choose a time from now through 48 hours ahead.
          </p>
          {choices.length > 1 && (
            <div className="mt-3">
              <label htmlFor={offsetId} className="text-sm font-medium text-slate-800">
                UTC offset
              </label>
              <select
                id={offsetId}
                value={values.utcOffset}
                onChange={(event) => onChange('utcOffset', event.target.value)}
                onBlur={() => onBlur('departure')}
                aria-invalid={Boolean(errors.departure)}
                aria-describedby={errors.departure ? `${departureId}-error` : undefined}
                className={inputClass}
              >
                <option value="">Choose an occurrence</option>
                {choices.map((choice, index) => (
                  <option key={choice.offset} value={choice.offset}>
                    UTC{choice.offset} · {index === 0 ? 'First' : 'Second'} occurrence
                  </option>
                ))}
              </select>
            </div>
          )}
          {errors.departure && (
            <p
              id={`${departureId}-error`}
              role="alert"
              className="mt-2 text-sm leading-5 text-slate-700"
            >
              {errors.departure}
            </p>
          )}
        </div>

        <div hidden={fieldsOnly && activeStep !== 3}>
          <label htmlFor={cargoId} className="text-sm font-medium text-slate-800">
            Cargo weight (lb)
          </label>
          <div className="relative">
            <input
              id={cargoId}
              name="load_weight_lb"
              type="text"
              inputMode="numeric"
              required
              autoComplete="off"
              placeholder="e.g. 35,000"
              value={values.cargoWeight}
              onChange={(event) => onChange('cargoWeight', event.target.value)}
              onFocus={fieldsOnly ? undefined : onCargoFocus}
              onBlur={() => onBlur('cargoWeight')}
              aria-invalid={Boolean(errors.cargoWeight)}
              aria-describedby={`${cargoId}-help${errors.cargoWeight ? ` ${cargoId}-error` : ''}`}
              className={`${inputClass} pr-12 tabular-nums`}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-4 top-1/2 mt-1 -translate-y-1/2 text-sm text-slate-500"
            >
              lb
            </span>
          </div>
          <p id={`${cargoId}-help`} className="mt-2 text-xs leading-5 text-slate-600">
            Whole pounds, from 0 to 100,000.
          </p>
          {errors.cargoWeight && (
            <p
              id={`${cargoId}-error`}
              role="alert"
              className="mt-2 text-sm leading-5 text-slate-700"
            >
              {errors.cargoWeight}
            </p>
          )}
        </div>
        <fieldset
          hidden={fieldsOnly && activeStep !== 4}
          aria-describedby={`${id}-interval-help`}
        >
          <legend className="text-sm font-medium text-slate-800">
            Checkpoint interval
          </legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {[10, 25, 50].map((interval) => (
              <label key={interval} className="relative cursor-pointer">
                <input
                  type="radio"
                  name="checkpoint_interval_miles"
                  value={interval}
                  checked={values.checkpointInterval === String(interval)}
                  onChange={(event) =>
                    onChange('checkpointInterval', event.target.value)
                  }
                  className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
                />
                <span className="flex min-h-12 items-center justify-center rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 peer-checked:border-slate-700 peer-checked:bg-slate-100 peer-checked:text-slate-800 peer-focus-visible:ring-2 peer-focus-visible:ring-slate-600 peer-focus-visible:ring-offset-2">
                  {interval} mi
                </span>
              </label>
            ))}
          </div>
          <p
            id={`${id}-interval-help`}
            className="mt-2 text-xs leading-5 text-slate-600"
          >
            Smaller intervals give finer detail but take longer
          </p>
        </fieldset>
      </div>

      {!fieldsOnly && (
        <>
          {assessmentAction ?? (
            <button
              type="submit"
              disabled
              aria-describedby={`${id}-analysis-note`}
              className="mt-6 min-h-12 w-full cursor-not-allowed rounded-xl bg-slate-100 px-4 py-3 text-sm font-semibold text-slate-500"
            >
              Analyze routes
            </button>
          )}
          <p
            id={`${id}-analysis-note`}
            className="mt-3 text-xs leading-5 text-slate-600"
          >
            {assessed
              ? 'Weather assessed at checkpoint arrival times. Results are decision support, not a travel guarantee.'
              : 'No trip has been analyzed. Use Analyze routes for ETA weather, or preview routes and ETAs only.'}
          </p>
          {previewAction}
        </>
      )}
    </Root>
  );
}
