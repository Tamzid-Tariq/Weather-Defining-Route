import { useReducer } from 'react';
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
  values: TripDetailsValues;
  touched: { departure: boolean; cargoWeight: boolean };
  checkedAtMs: number;
}

type Action =
  | { type: 'change'; field: TripField; value: string; nowMs: number }
  | { type: 'blur'; field: TripField; nowMs: number }
  | { type: 'cargo-focus' }
  | { type: 'validate'; nowMs: number };

function reducer(state: FormState, action: Action): FormState {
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
  const [state, dispatch] = useReducer(
    reducer,
    { now: getNow(), timeZone },
    ({ now, timeZone }): FormState => ({
      values: {
        departure: nextFullHour(now, timeZone),
        utcOffset: '',
        cargoWeight: '',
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

  return (
    <TripDetailsForm
      values={state.values}
      timeZone={timeZone}
      choices={departure.choices}
      errors={{
        departure: state.touched.departure ? departure.error : null,
        cargoWeight: state.touched.cargoWeight
          ? cargoError(state.values.cargoWeight)
          : null,
      }}
      onChange={(field, value) =>
        dispatch({ type: 'change', field, value, nowMs: getNow().getTime() })
      }
      onBlur={(field) => dispatch({ type: 'blur', field, nowMs: getNow().getTime() })}
      onCargoFocus={() => dispatch({ type: 'cargo-focus' })}
      onValidate={() => dispatch({ type: 'validate', nowMs: getNow().getTime() })}
    />
  );
}
