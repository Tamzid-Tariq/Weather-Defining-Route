/** Display rounding only; never used to compare or rank routes. */
export function formatDuration(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  return `${Math.floor(minutes / 60)} h ${minutes % 60} m`;
}

export function formatTripTime(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value));
}

export function formatTripDate(value: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-US', {
    timeZone,
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(value));
}

export function formatAverageRisk(value: number | null | undefined): string {
  return value == null ? 'No data' : value.toFixed(3);
}

export function formatModerateDifference(
  recommendedMiles: number,
  fastestMiles: number,
): string {
  const difference = fastestMiles - recommendedMiles;
  if (Math.abs(difference) < 0.005) return 'Same Moderate miles (to 0.01 mi)';
  return `${Math.abs(difference).toFixed(2)} ${difference > 0 ? 'fewer' : 'more'} Moderate miles`;
}
