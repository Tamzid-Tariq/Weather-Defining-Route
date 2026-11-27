import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Place } from '../../api/preview';
import LocationSearch from './LocationSearch';
import TripDetailsForm, { type TripField } from './TripDetailsForm';
import { formatTripDate, formatTripTime } from '../../domain/presentation';
import {
  localValue,
  type DepartureChoice,
  type TripDetailsValues,
} from './tripDetails';

const questions = [
  'Where are you starting?',
  'Where are you heading?',
  'When are you leaving?',
  'What is your cargo weight?',
  'How often should we check?',
  'Review your trip.',
];
const labels = [
  'Origin',
  'Destination',
  'Departure date and time',
  'Cargo weight (lb)',
  'Checkpoint interval',
];
export interface WizardProps {
  step: number;
  onStep: (step: number) => void;
  confirmed: boolean[];
  onConfirm: (update: (value: boolean[]) => boolean[]) => void;
  origin: Place | null;
  destination: Place | null;
  values: TripDetailsValues;
  timeZone: string;
  choices: DepartureChoice[];
  validSteps: boolean[];
  errors: { departure: string | null; cargoWeight: string | null };
  locationErrors: { origin: string | null; destination: string | null };
  onLocation: (field: 'origin' | 'destination', value: Place | null) => void;
  onProviderMode: (mode: 'mock' | 'live') => void;
  onChange: (field: TripField, value: string) => void;
  onBlur: (field: TripField) => void;
  onCargoFocus: () => void;
  onSubmit: (weather: boolean) => void;
  onSwap: () => void;
  getNow: () => Date;
  pending: boolean;
  errorContent: ReactNode;
  hasResult: boolean;
}
export default function PlannerWizard(props: WizardProps) {
  const { step, onStep, values, timeZone } = props;
  const { confirmed, onConfirm: setConfirmed } = props;
  const [editing, setEditing] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, [step]);
  const completed = confirmed.filter(
    (value, index) => value && props.validSteps[index],
  ).length;
  const progress = completed * 20;
  const next = () => {
    if (!props.validSteps[step]) {
      if (step === 2) props.onBlur('departure');
      if (step === 3) props.onBlur('cargoWeight');
      return;
    }
    setConfirmed((current) =>
      current.map((value, index) => (index === step ? true : value)),
    );
    onStep(editing ? 5 : step + 1);
    setEditing(false);
  };
  const edit = (index: number) => {
    setEditing(true);
    onStep(index);
  };
  const invalidate = (index: number) =>
    setConfirmed((current) => current.map((value, i) => (i === index ? false : value)));
  const change = (field: TripField, value: string) => {
    invalidate(field === 'cargoWeight' ? 3 : field === 'checkpointInterval' ? 4 : 2);
    props.onChange(field, value);
  };
  const departureChoice =
    props.choices.length === 1
      ? props.choices[0]
      : props.choices.find((choice) => choice.offset === values.utcOffset);
  const departureAnswer = departureChoice
    ? `${formatTripDate(departureChoice.iso, timeZone)} · ${formatTripTime(departureChoice.iso, timeZone)} · ${timeZone}${props.choices.length > 1 ? ` (UTC${departureChoice.offset})` : ''}`
    : `${values.departure.replace('T', ' ')} · ${timeZone}`;
  const answers = [
    props.origin?.label ?? 'Choose a location',
    props.destination?.label ?? 'Choose a location',
    departureAnswer,
    `${values.cargoWeight || 'Not entered'} lb`,
    `Every ${values.checkpointInterval} mi`,
  ];
  return (
    <section className="wizard-page" data-review={step === 5} aria-label="Trip planner">
      <div className="wizard-progress">
        <div className="flex justify-between text-xs text-slate-600 mb-3">
          <span>{step === 5 ? 'Review' : `Step ${step + 1} of 5`}</span>
          <span aria-live="polite">{progress}%</span>
        </div>
        <div
          role="progressbar"
          aria-label="Completed trip inputs"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="progress-track"
        >
          <span style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="wizard-question" key={step}>
        <p className="eyebrow">{step === 5 ? 'ONE LAST LOOK' : 'PLAN YOUR TRIP'}</p>
        <h2 ref={heading} tabIndex={-1} className="wizard-heading">
          {questions[step]}
        </h2>
        <form
          aria-label="Trip details"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            if (step === 5) props.onSubmit(true);
            else next();
          }}
        >
          <div hidden={step !== 0}>
            <LocationSearch
              label="Origin"
              selected={props.origin}
              error={props.locationErrors.origin}
              onProviderMode={props.onProviderMode}
              onSelect={(place) => {
                invalidate(0);
                props.onLocation('origin', place);
              }}
            />
          </div>
          <div hidden={step !== 1}>
            <LocationSearch
              label="Destination"
              selected={props.destination}
              error={props.locationErrors.destination}
              onProviderMode={props.onProviderMode}
              onSelect={(place) => {
                invalidate(1);
                props.onLocation('destination', place);
              }}
            />
          </div>
          <TripDetailsForm
            fieldsOnly
            activeStep={step}
            values={values}
            timeZone={timeZone}
            choices={props.choices}
            errors={props.errors}
            onChange={change}
            onBlur={props.onBlur}
            onCargoFocus={props.onCargoFocus}
            onValidate={() => props.onSubmit(true)}
          />
          {step === 2 && (
            <div className="quick-picks">
              <button
                type="button"
                onClick={() =>
                  change(
                    'departure',
                    localValue(new Date(props.getNow().getTime() + 3600000), timeZone),
                  )
                }
              >
                In 1 hour
              </button>
              <button
                type="button"
                onClick={() => {
                  const today = localValue(props.getNow(), timeZone).slice(0, 10);
                  const nextDay = new Date(`${today}T12:00:00Z`);
                  nextDay.setUTCDate(nextDay.getUTCDate() + 1);
                  change('departure', `${nextDay.toISOString().slice(0, 10)}T06:00`);
                }}
              >
                Tomorrow 6 AM
              </button>
            </div>
          )}
          {step === 3 && (
            <div className="quick-picks">
              {[10000, 20000, 30000, 40000].map((weight) => (
                <button
                  key={weight}
                  type="button"
                  onClick={() => change('cargoWeight', weight.toLocaleString('en-US'))}
                >
                  {weight.toLocaleString('en-US')} lb
                </button>
              ))}
            </div>
          )}
          {step === 5 && (
            <>
              <dl className="review-answers">
                {labels.map((label, index) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>
                      <div>
                        {answers[index]}
                        {!props.validSteps[index] && (
                          <p className="text-sm font-semibold mt-1">
                            Check this answer before analyzing.
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        aria-label={`Edit ${label}`}
                        onClick={() => edit(index)}
                      >
                        Edit <span aria-hidden="true">↗</span>
                      </button>
                    </dd>
                  </div>
                ))}
              </dl>
              <button
                type="submit"
                disabled={!props.validSteps.every(Boolean) || props.pending}
                className="primary-action mt-6 w-full"
              >
                Analyze routes <span aria-hidden="true">↗</span>
              </button>
              <button
                type="button"
                disabled={!props.origin || !props.destination}
                className="secondary-action w-full mt-3"
                onClick={props.onSwap}
              >
                Swap origin and destination
              </button>
              <button
                type="button"
                disabled={!props.validSteps.every(Boolean) || props.pending}
                className="secondary-action w-full mt-3"
                onClick={() => props.onSubmit(false)}
              >
                Preview routes &amp; ETAs
              </button>
              <p className="text-xs text-slate-600 mt-2">
                Route-only preview · No weather assessment.
              </p>
            </>
          )}
          {props.errorContent}
          <div className="wizard-actions">
            <button
              type="button"
              className="secondary-action"
              onClick={() => {
                if (step === 0) window.location.hash = 'landing';
                else {
                  setEditing(false);
                  onStep(step === 5 ? 4 : step - 1);
                }
              }}
            >
              Back
            </button>
            {step < 5 && (
              <button
                type="submit"
                disabled={!props.validSteps[step]}
                className="primary-action"
              >
                Continue <span aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </form>
        {!props.hasResult && (
          <p className="mt-5 text-xs text-slate-600">No trip has been analyzed.</p>
        )}
      </div>
    </section>
  );
}
