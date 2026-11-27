import type { PreviewTrip } from '../../api/preview';
import { formatTripDate } from '../../domain/presentation';

export default function TripGist({
  trip,
  timeZone,
  onEdit,
}: {
  trip: PreviewTrip | null;
  timeZone: string;
  onEdit: () => void;
}) {
  const time = trip
    ? new Intl.DateTimeFormat('en-US', {
        timeZone,
        weekday: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }).format(new Date(trip.departure_time))
    : '';
  const summary = trip
    ? `${trip.origin.label} → ${trip.destination.label} · ${time} · ${trip.load_weight_lb.toLocaleString('en-US')} lb · every ${trip.checkpoint_interval_miles} mi · ${timeZone}`
    : 'Your trip';
  return (
    <div className="trip-gist">
      <button
        type="button"
        className="gist-back"
        aria-label="Back to trip review"
        onClick={onEdit}
      >
        ←
      </button>
      <div
        role="region"
        aria-label="Trip summary"
        tabIndex={0}
        title={
          trip
            ? `${summary} · ${formatTripDate(trip.departure_time, timeZone)}`
            : summary
        }
        className="gist-text"
      >
        {summary}
      </div>
      <button
        type="button"
        className="gist-edit"
        aria-label="Edit trip"
        onClick={onEdit}
      >
        Edit <span aria-hidden="true">↗</span>
      </button>
    </div>
  );
}
