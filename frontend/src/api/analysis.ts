import {
  ApiError,
  enumText,
  parsePreview,
  readApiBody,
  type Heatmap,
  type PreviewTrip,
  type RoutePreview,
} from './preview';

export interface RouteAnalysis extends RoutePreview {
  analysis_id: string;
  generated_at: string;
  request: PreviewTrip;
  heatmap: Heatmap | null;
}
type ObjectValue = Record<string, unknown>;
const object = (value: unknown): value is ObjectValue =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const stamp = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.endsWith('Z') &&
  Number.isFinite(Date.parse(value));
const coord = (value: unknown): value is [number, number] =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every(finite) &&
  Math.abs(value[0]) <= 180 &&
  Math.abs(value[1]) <= 90;
const levels = ['low', 'moderate', 'high', 'severe', 'no_travel', 'unknown'];
const missing = [
  'PROVIDER_ERROR',
  'QUOTA_EXHAUSTED',
  'BEYOND_FORECAST_HORIZON',
  'INVALID_VALUE',
  'NOT_RETURNED',
];
const warningCodes = [
  'NO_ROUTES',
  'FEWER_ROUTES_THAN_REQUESTED',
  'GEOMETRY_DISTANCE_MISMATCH',
  'ETA_APPROXIMATED',
  'WEATHER_PARTIAL',
  'WEATHER_UNAVAILABLE',
  'WEATHER_QUOTA_EXHAUSTED',
];

function warningList(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    !value.every(
      (item) =>
        object(item) &&
        warningCodes.includes(enumText(item.code)) &&
        typeof item.message === 'string' &&
        (item.route_id === null || typeof item.route_id === 'string'),
    )
  )
    throw new ApiError('Analysis returned invalid warnings. Please try again.');
  return value.map((item: ObjectValue) => enumText(item.code));
}

function validHeatmap(value: unknown, departure: string): value is Heatmap {
  if (
    !object(value) ||
    value.reference_time !== departure ||
    !Array.isArray(value.offset_hours) ||
    value.offset_hours.length !== 49 ||
    !value.offset_hours.every((hour, index) => hour === index) ||
    value.buffer_miles !== 25 ||
    !finite(value.cell_width_miles) ||
    value.cell_width_miles < 25 ||
    !Array.isArray(value.cells) ||
    value.cells.length === 0 ||
    value.cells.length > 200 ||
    !Array.isArray(value.risk_grid) ||
    value.risk_grid.length !== 49
  )
    return false;
  const cells = value.cells;
  return (
    cells.every(
      (cell) =>
        object(cell) &&
        typeof cell.id === 'string' &&
        coord(cell.center) &&
        object(cell.geometry) &&
        cell.geometry.type === 'Polygon' &&
        Array.isArray(cell.geometry.coordinates) &&
        cell.geometry.coordinates.length === 1 &&
        cell.geometry.coordinates.every(
          (ring: unknown) =>
            Array.isArray(ring) &&
            ring.length >= 4 &&
            ring.every(coord) &&
            ring[0][0] === ring[ring.length - 1][0] &&
            ring[0][1] === ring[ring.length - 1][1],
        ),
    ) &&
    new Set(cells.map((cell: ObjectValue) => cell.id)).size === cells.length &&
    value.risk_grid.every(
      (row: unknown) =>
        Array.isArray(row) &&
        row.length === cells.length &&
        row.every((level) => levels.includes(enumText(level))),
    )
  );
}

export function parseAnalysis(value: unknown): RouteAnalysis {
  const invalid = () =>
    new ApiError('Analysis returned an invalid response. Please try again.');
  if (
    !object(value) ||
    typeof value.analysis_id !== 'string' ||
    !value.analysis_id ||
    !stamp(value.generated_at) ||
    !object(value.request) ||
    !stamp(value.request.departure_time) ||
    !Array.isArray(value.routes)
  )
    throw invalid();
  const request = value.request;
  if (
    !object(request.origin) ||
    !object(request.destination) ||
    typeof request.origin.label !== 'string' ||
    typeof request.destination.label !== 'string' ||
    !coord(request.origin.coordinates) ||
    !coord(request.destination.coordinates) ||
    !Number.isInteger(request.load_weight_lb) ||
    !finite(request.checkpoint_interval_miles) ||
    ![10, 25, 50].includes(request.checkpoint_interval_miles) ||
    !finite(request.load_weight_lb) ||
    request.load_weight_lb < 0 ||
    request.load_weight_lb > 100000 ||
    !request.origin.label.trim() ||
    request.origin.label.length > 200 ||
    !request.destination.label.trim() ||
    request.destination.label.length > 200 ||
    (request.origin.coordinates[0] === request.destination.coordinates[0] &&
      request.origin.coordinates[1] === request.destination.coordinates[1])
  )
    throw invalid();
  if (
    value.routes.length === 0
      ? value.heatmap !== null
      : !validHeatmap(value.heatmap, enumText(request.departure_time))
  )
    throw invalid();
  const normalized = {
    ...value,
    assessment: 'performed',
    map_style: value.provider_mode === 'live' ? 'openfreemap' : 'local',
    warnings: warningList(value.warnings),
    routes: value.routes.map((route: unknown) => {
      if (!object(route) || !Array.isArray(route.checkpoints)) throw invalid();
      for (const point of route.checkpoints) {
        if (
          !object(point) ||
          !object(point.weather_timestamps) ||
          !object(point.missing_reasons) ||
          !['wind', 'rain', 'snow'].every(
            (name) =>
              (point.weather_timestamps as ObjectValue)[name] === null ||
              stamp((point.weather_timestamps as ObjectValue)[name]),
          ) ||
          !['wind', 'rain', 'snow'].every(
            (name) =>
              (point.missing_reasons as ObjectValue)[name] === null ||
              missing.includes(enumText((point.missing_reasons as ObjectValue)[name])),
          )
        )
          throw invalid();
      }
      return { ...route, warnings: warningList(route.warnings) };
    }),
  };
  const parsed = parsePreview(normalized);
  return {
    ...parsed,
    analysis_id: value.analysis_id,
    generated_at: value.generated_at,
    request: request as unknown as PreviewTrip,
    heatmap: value.heatmap as Heatmap | null,
  };
}

export async function analyzeRoutes(
  trip: PreviewTrip,
  signal: AbortSignal,
): Promise<RouteAnalysis> {
  return parseAnalysis(
    await readApiBody(
      await fetch('/api/v1/route-analyses', {
        method: 'POST',
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trip),
      }),
    ),
  );
}
