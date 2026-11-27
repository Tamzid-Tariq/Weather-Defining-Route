const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const formatters = new Map<string, Intl.DateTimeFormat>();

export interface TripDetailsValues {
  departure: string;
  utcOffset: string;
  cargoWeight: string;
  checkpointInterval: string;
}

export interface DepartureChoice {
  offset: string;
  iso: string;
  instantMs: number;
}

function formatter(timeZone: string): Intl.DateTimeFormat {
  let result = formatters.get(timeZone);
  if (!result) {
    result = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, result);
  }
  return result;
}

export function localValue(instant: Date, timeZone: string): string {
  const parts = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(instant)
      .map((part) => [part.type, part.value]),
  );
  return `${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

function wallTimeMs(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const [year, month, day, hour, minute] = value.split(/[-T:]/).map(Number);
  if (year < 1) return null;
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(hour, minute, 0, 0);
  return date.toISOString().slice(0, 16) === value ? date.getTime() : null;
}

function offsetLabel(minutesEast: number): string {
  const absolute = Math.abs(minutesEast);
  const hours = String(Math.floor(absolute / 60)).padStart(2, '0');
  const minutes = String(absolute % 60).padStart(2, '0');
  return `${minutesEast < 0 ? '-' : '+'}${hours}:${minutes}`;
}

export function departureChoices(value: string, timeZone: string): DepartureChoice[] {
  const wallMs = wallTimeMs(value);
  if (wallMs === null) return [];

  // Obtain zone offsets on both sides of nearby clock transitions, then round-trip
  // every candidate. No Date(string) parsing of a timezone-free wall-clock value.
  const offsets = new Set<number>();
  for (let hours = -48; hours <= 48; hours += 6) {
    const instantMs = wallMs + hours * HOUR_MS;
    const localMs = wallTimeMs(localValue(new Date(instantMs), timeZone));
    if (localMs !== null) offsets.add((localMs - instantMs) / MINUTE_MS);
  }
  return [...offsets]
    .map((minutesEast) => {
      const instantMs = wallMs - minutesEast * MINUTE_MS;
      const offset = offsetLabel(minutesEast);
      return { instantMs, offset, iso: `${value}:00${offset}` };
    })
    .filter((choice) => localValue(new Date(choice.instantMs), timeZone) === value)
    .sort((left, right) => left.instantMs - right.instantMs);
}

export function validateDeparture(
  value: string,
  timeZone: string,
  selectedOffset: string,
  now: Date,
): {
  departure: DepartureChoice | null;
  choices: DepartureChoice[];
  error: string | null;
} {
  const choices = departureChoices(value, timeZone);
  const invalid = (error: string) => ({ departure: null, choices, error });
  if (!value) return invalid('Choose a departure date and time.');
  if (wallTimeMs(value) === null)
    return invalid('Enter a valid departure date and time.');
  if (choices.length === 0) {
    return invalid(
      `This local time does not exist in ${timeZone}. Choose a different time.`,
    );
  }
  if (choices.length > 1 && !selectedOffset) {
    return invalid(`This time occurs twice in ${timeZone}. Choose a UTC offset.`);
  }
  const departure = selectedOffset
    ? choices.find((choice) => choice.offset === selectedOffset)
    : choices[0];
  if (!departure) return invalid('Choose a valid UTC offset for this departure.');
  if (departure.instantMs < now.getTime())
    return invalid('Departure cannot be in the past.');
  if (departure.instantMs > now.getTime() + 48 * HOUR_MS) {
    return invalid('Choose a departure within the next 48 hours.');
  }
  return { departure, choices, error: null };
}

export function nextFullHour(now: Date, timeZone: string): string {
  // Iterate real minutes so fractional-offset zones and DST jumps keep :00 local.
  let instantMs = (Math.floor(now.getTime() / MINUTE_MS) + 1) * MINUTE_MS;
  for (let minute = 0; minute < 180; minute++, instantMs += MINUTE_MS) {
    const value = localValue(new Date(instantMs), timeZone);
    if (value.endsWith(':00')) return value;
  }
  throw new Error('The next local full hour could not be resolved.');
}

export function parseCargoWeight(value: string): number | null {
  const trimmed = value.trim();
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(trimmed)) return null;
  const pounds = Number(trimmed.replaceAll(',', ''));
  return Number.isInteger(pounds) && pounds >= 0 && pounds <= 100_000 ? pounds : null;
}

export function cargoError(value: string): string | null {
  if (!value.trim()) return 'Enter the cargo weight in pounds.';
  return parseCargoWeight(value) === null
    ? 'Enter a whole number from 0 to 100,000 lb.'
    : null;
}

export function formattedCargo(value: string): string {
  const pounds = parseCargoWeight(value);
  return pounds === null ? value : new Intl.NumberFormat('en-US').format(pounds);
}
