import type { PreviewRoute } from '../../api/preview';
import { riskMetadata } from '../../domain/risk';
import { formatTripDate, formatTripTime } from '../../domain/presentation';

export type Checkpoint = PreviewRoute['checkpoints'][number];
const missingLabels = {
  PROVIDER_ERROR: 'Weather provider unavailable',
  QUOTA_EXHAUSTED: 'Free weather quota reached',
  BEYOND_FORECAST_HORIZON: 'Outside the available forecast',
  INVALID_VALUE: 'Invalid weather value or units',
  NOT_RETURNED: 'Weather not returned',
};

export default function CheckpointDetails({
  point,
  timeZone,
  onClose,
}: {
  point: Checkpoint;
  timeZone: string;
  onClose?: () => void;
}) {
  const time = (value: string) =>
    new Intl.DateTimeFormat('en-US', {
      timeZone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'longOffset',
    }).format(new Date(value));
  return (
    <section
      role="region"
      aria-label={`Checkpoint ${point.index} details`}
      className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-900"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && onClose) {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">
          Checkpoint {point.index} · Mile {point.distance_miles.toFixed(1)}
        </h3>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close checkpoint details"
            className="min-h-11 min-w-11 rounded-lg border border-slate-300 px-2 focus-visible:ring-2 focus-visible:ring-slate-600"
          >
            ×
          </button>
        )}
      </div>
      <p className="mt-2" title={`${time(point.eta)} · ${timeZone}`}>
        ETA: {formatTripDate(point.eta, timeZone)} ·{' '}
        {formatTripTime(point.eta, timeZone)}
      </p>
      {point.risk ? (
        <>
          <p className="mt-2 font-semibold">
            {riskMetadata[point.risk.level].symbol}{' '}
            {riskMetadata[point.risk.level].label} · Data: {point.risk.data_status}
          </p>
          <p className="mt-1 text-xs">
            Drivers: {point.risk.drivers.join(', ') || 'No known hazard'}.{' '}
            {point.risk.load_rule_id ? `Load rule ${point.risk.load_rule_id}.` : ''}{' '}
            {point.risk.level === 'unknown' && point.risk.min_level
              ? `Known minimum: ${riskMetadata[point.risk.min_level].label}.`
              : ''}
          </p>
          <dl className="mt-3 space-y-2 text-xs">
            {(['wind', 'rain', 'snow'] as const).map((hazard) => {
              const field = {
                wind: 'wind_mph',
                rain: 'rain_in_hr',
                snow: 'snow_in_hr',
              } as const;
              const value = point.weather?.[field[hazard]];
              const reason = point.missing_reasons?.[hazard];
              const stamp = point.weather_timestamps?.[hazard];
              return (
                <div key={hazard}>
                  <dt className="font-semibold capitalize">
                    {hazard} {hazard === 'wind' ? '(mph)' : '(in/hr)'}
                  </dt>
                  <dd title={stamp ? `${time(stamp)} · ${timeZone}` : undefined}>
                    {value === null || value === undefined
                      ? `No data · ${reason ? missingLabels[reason] : 'Weather not returned'}`
                      : `${value.toFixed(hazard === 'wind' ? 1 : 3)}${stamp ? ` · Sample ${formatTripDate(stamp, timeZone) !== formatTripDate(point.eta, timeZone) ? formatTripDate(stamp, timeZone) + ' · ' : ''}${formatTripTime(stamp, timeZone)}` : ''}`}
                  </dd>
                </div>
              );
            })}
          </dl>
        </>
      ) : (
        <p className="mt-2">No weather assessment.</p>
      )}
    </section>
  );
}
