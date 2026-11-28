export interface Place {
  id: string;
  label: string;
  coordinates: [number, number];
}

export interface PreviewTrip {
  origin: Omit<Place, 'id'>;
  destination: Omit<Place, 'id'>;
  departure_time: string;
  load_weight_lb: number;
  checkpoint_interval_miles: number;
}

export interface PreviewRoute {
  id: string;
  provider_index: number;
  geometry: { type: 'LineString'; coordinates: [number, number][] };
  distance_miles: number;
  duration_seconds: number;
  arrival_time: string;
  eta_method: 'provider_profile' | 'distance_proportional';
  checkpoints: ({
    index: number;
    coordinates: [number, number];
    distance_miles: number;
    eta: string;
  } & Partial<CheckpointWeather>)[];
  warnings: string[];
  zones?: {
    checkpoint_index: number;
    start_miles: number;
    end_miles: number;
    geometry: { type: 'LineString'; coordinates: [number, number][] };
    risk_level?: RiskLevel;
  }[];
  summary?: {
    risk_miles: Record<RiskLevel, number>;
    average_risk_score: number | null;
    max_risk_level: RiskLevel | null;
    data_coverage_ratio: number;
  };
  eligible?: boolean;
  rank?: number | null;
  ineligibility_reasons?: {
    code: 'NO_TRAVEL_CONDITION' | 'INSUFFICIENT_WEATHER_DATA';
    checkpoint_index: number;
  }[];
}

export type RiskLevel =
  'low' | 'moderate' | 'high' | 'severe' | 'no_travel' | 'unknown';
export interface CheckpointWeather {
  weather_timestamps: Record<'wind' | 'rain' | 'snow', string | null>;
  missing_reasons: Record<
    'wind' | 'rain' | 'snow',
    | 'PROVIDER_ERROR'
    | 'QUOTA_EXHAUSTED'
    | 'BEYOND_FORECAST_HORIZON'
    | 'INVALID_VALUE'
    | 'NOT_RETURNED'
    | null
  >;
  weather: {
    wind_mph: number | null;
    rain_in_hr: number | null;
    snow_in_hr: number | null;
  };
  risk: {
    level: RiskLevel;
    score: number | null;
    data_status: 'ok' | 'incomplete' | 'missing';
    min_level: RiskLevel | null;
    drivers: string[];
    load_rule_id: string | null;
  };
}
export interface Recommendation {
  status: 'recommended' | 'insufficient_data' | 'no_eligible_route' | 'no_routes';
  route_id: string | null;
  deciding_criterion:
    | 'only_eligible_route'
    | 'severe_miles'
    | 'high_miles'
    | 'average_risk'
    | 'duration'
    | 'tie_break'
    | null;
  comparison: {
    runner_up_route_id: string;
    recommended_value: number;
    runner_up_value: number;
  } | null;
}

export interface RoutePreview {
  provider_mode: 'mock' | 'live';
  assessment: 'not_performed' | 'performed';
  routes: PreviewRoute[];
  warnings: string[];
  recommendation?: Recommendation;
  rules_version?: string;
  map_style?: 'local' | 'openfreemap';
  heatmap?: Heatmap | null;
  request?: PreviewTrip;
}

export interface Heatmap {
  reference_time: string;
  offset_hours: number[];
  buffer_miles: number;
  cell_width_miles: number;
  cells: {
    id: string;
    center: [number, number];
    geometry: { type: 'Polygon'; coordinates: [number, number][][] };
  }[];
  risk_grid: RiskLevel[][];
}

export const enumText = (value: unknown): string =>
  typeof value === 'string' ? value : '\0';

type JsonObject = Record<string, unknown>;
const object = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const number = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const coordinate = (value: unknown): value is [number, number] =>
  Array.isArray(value) &&
  value.length === 2 &&
  value.every(number) &&
  Math.abs(value[0]) <= 180 &&
  Math.abs(value[1]) <= 90;
const timestamp = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.endsWith('Z') &&
  Number.isFinite(Date.parse(value));
const strings = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((v: unknown) => typeof v === 'string');

export class ApiError extends Error {
  constructor(
    message: string,
    public details: JsonObject = {},
    public requestId: string | null = null,
    public code: string | null = null,
  ) {
    super(message);
  }
}

export async function readApiBody(response: Response): Promise<unknown> {
  let value: unknown;
  try {
    value = await response.json();
  } catch {
    throw new ApiError('The server returned an unreadable response. Please try again.');
  }
  if (!response.ok) {
    const error = object(value) && object(value.error) ? value.error : {};
    const retry = response.headers.get('Retry-After');
    const wait = retry && /^\d+$/.test(retry) ? ` Try again in ${retry} seconds.` : '';
    throw new ApiError(
      (typeof error.message === 'string'
        ? error.message
        : 'The request failed. Please try again.') + wait,
      object(error.fields) ? error.fields : {},
      object(value) && typeof value.request_id === 'string' ? value.request_id : null,
      typeof error.code === 'string' ? error.code : null,
    );
  }
  return value;
}

export async function searchPlaces(
  query: string,
  signal: AbortSignal,
): Promise<{ places: Place[]; mode: 'mock' | 'live' }> {
  const response = await fetch(
    `/api/v1/places?q=${encodeURIComponent(query)}&limit=5`,
    { signal },
  );
  const value = await readApiBody(response);
  const mode = response.headers.get('X-Provider-Mode');
  if (
    !object(value) ||
    !Array.isArray(value.places) ||
    value.places.length > 5 ||
    (mode !== 'mock' && mode !== 'live') ||
    !value.places.every(
      (p: unknown) =>
        object(p) &&
        typeof p.id === 'string' &&
        typeof p.label === 'string' &&
        coordinate(p.coordinates),
    )
  ) {
    throw new ApiError('Search returned an invalid response. Please try again.');
  }
  return { places: value.places as Place[], mode };
}

function validRoute(route: unknown): route is PreviewRoute {
  if (
    !object(route) ||
    typeof route.id !== 'string' ||
    !number(route.provider_index) ||
    !Number.isInteger(route.provider_index) ||
    route.provider_index < 0 ||
    !number(route.distance_miles) ||
    route.distance_miles <= 0 ||
    !number(route.duration_seconds) ||
    !Number.isInteger(route.duration_seconds) ||
    route.duration_seconds <= 0 ||
    !timestamp(route.arrival_time) ||
    !['provider_profile', 'distance_proportional'].includes(
      enumText(route.eta_method),
    ) ||
    !strings(route.warnings) ||
    !object(route.geometry) ||
    route.geometry.type !== 'LineString' ||
    !Array.isArray(route.geometry.coordinates) ||
    route.geometry.coordinates.length < 2 ||
    !route.geometry.coordinates.every(coordinate) ||
    !Array.isArray(route.checkpoints) ||
    route.checkpoints.length < 2 ||
    !Array.isArray(route.zones) ||
    !route.zones.every(validZone) ||
    route.zones.length !== route.checkpoints.length
  )
    return false;
  const points = route.checkpoints;
  return (
    points.every(
      (p: unknown, index: number) =>
        object(p) &&
        p.index === index &&
        coordinate(p.coordinates) &&
        number(p.distance_miles) &&
        p.distance_miles >= 0 &&
        timestamp(p.eta) &&
        (index === 0
          ? p.distance_miles === 0
          : object(points[index - 1]) &&
            p.distance_miles > Number(points[index - 1].distance_miles) &&
            Date.parse(p.eta) >= Date.parse(enumText(points[index - 1].eta))),
    ) &&
    object(points.at(-1)) &&
    points.at(-1).distance_miles === route.distance_miles &&
    points.at(-1).eta === route.arrival_time
  );
}

export async function previewRoutes(
  trip: PreviewTrip,
  signal: AbortSignal,
  assessWeather = false,
): Promise<RoutePreview> {
  const value = await readApiBody(
    await fetch(`/api/v1/route-previews${assessWeather ? '?assessment=weather' : ''}`, {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trip),
    }),
  );
  return parsePreview(value);
}

export function parsePreview(value: unknown): RoutePreview {
  if (
    !object(value) ||
    !['mock', 'live'].includes(enumText(value.provider_mode)) ||
    !['not_performed', 'performed'].includes(enumText(value.assessment)) ||
    !strings(value.warnings) ||
    !Array.isArray(value.routes) ||
    value.routes.length > 3 ||
    !value.routes.every(validRoute) ||
    value.routes.reduce((n, r: PreviewRoute) => n + r.checkpoints.length, 0) > 1000 ||
    new Set(value.routes.map((r: PreviewRoute) => r.id)).size !== value.routes.length ||
    new Set(value.routes.map((r: PreviewRoute) => r.provider_index)).size !==
      value.routes.length
  )
    throw new ApiError('Route preview returned an invalid response. Please try again.');
  if (value.assessment === 'performed' && !validAssessment(value))
    throw new ApiError(
      'Weather assessment returned an invalid response. Please try again.',
    );
  return value as unknown as RoutePreview;
}

const levels = ['low', 'moderate', 'high', 'severe', 'no_travel', 'unknown'];
const knownLevels = levels.slice(0, 5);
const nonnegative = (value: unknown) => number(value) && value >= 0;

/** Check API consistency only; weather classification and ranking stay on the server. */
export function isEligibleForRecommendation(route: PreviewRoute): boolean {
  return (
    route.eligible === true &&
    route.ineligibility_reasons?.length === 0 &&
    route.summary?.risk_miles.no_travel === 0 &&
    route.summary.risk_miles.unknown === 0 &&
    route.summary.max_risk_level !== 'no_travel' &&
    route.zones?.every(
      (zone) => zone.risk_level !== 'no_travel' && zone.risk_level !== 'unknown',
    ) === true &&
    route.checkpoints.length >= 2 &&
    route.checkpoints.every(
      (point) =>
        point.risk?.data_status === 'ok' &&
        point.risk.level !== 'no_travel' &&
        point.risk.level !== 'unknown' &&
        point.risk.min_level !== 'no_travel' &&
        [
          point.weather?.wind_mph,
          point.weather?.rain_in_hr,
          point.weather?.snow_in_hr,
        ].every(nonnegative) &&
        (['wind', 'rain', 'snow'] as const).every(
          (name) =>
            point.weather_timestamps?.[name] != null &&
            point.missing_reasons?.[name] === null,
        ),
    )
  );
}

export function recommendedRoute(
  result: Recommendation,
  routes: PreviewRoute[],
): PreviewRoute | undefined {
  return result.status === 'recommended'
    ? routes.find(
        (route) =>
          route.id === result.route_id &&
          route.rank === 1 &&
          isEligibleForRecommendation(route),
      )
    : undefined;
}

function validSummary(value: unknown): boolean {
  if (!object(value) || !object(value.risk_miles)) return false;
  const buckets = value.risk_miles;
  return (
    levels.every((level) => nonnegative(buckets[level])) &&
    (value.average_risk_score === null ||
      (number(value.average_risk_score) &&
        value.average_risk_score >= 0 &&
        value.average_risk_score <= 4)) &&
    (value.max_risk_level === null ||
      knownLevels.includes(enumText(value.max_risk_level))) &&
    number(value.data_coverage_ratio) &&
    value.data_coverage_ratio >= 0 &&
    value.data_coverage_ratio <= 1
  );
}

function validWeather(point: unknown): boolean {
  if (!object(point) || !object(point.weather) || !object(point.risk)) return false;
  const weather = point.weather;
  const risk = point.risk;
  return (
    ['wind_mph', 'rain_in_hr', 'snow_in_hr'].every(
      (field) => weather[field] === null || nonnegative(weather[field]),
    ) &&
    levels.includes(enumText(risk.level)) &&
    (risk.level === 'unknown'
      ? risk.score === null
      : risk.score === knownLevels.indexOf(enumText(risk.level))) &&
    ['ok', 'incomplete', 'missing'].includes(enumText(risk.data_status)) &&
    (risk.min_level === null || knownLevels.includes(enumText(risk.min_level))) &&
    strings(risk.drivers) &&
    risk.drivers.every((name) => ['wind', 'rain', 'snow'].includes(name)) &&
    (risk.load_rule_id === null ||
      ['LR-1', 'LR-2', 'LR-3'].includes(enumText(risk.load_rule_id)))
  );
}

function validZone(zone: unknown): boolean {
  return (
    object(zone) &&
    Number.isInteger(zone.checkpoint_index) &&
    nonnegative(zone.start_miles) &&
    number(zone.end_miles) &&
    zone.end_miles > Number(zone.start_miles) &&
    object(zone.geometry) &&
    zone.geometry.type === 'LineString' &&
    Array.isArray(zone.geometry.coordinates) &&
    zone.geometry.coordinates.length >= 2 &&
    zone.geometry.coordinates.every(coordinate)
  );
}

function validAssessment(value: JsonObject): boolean {
  const recommendation = value.recommendation;
  const routes = value.routes;
  if (
    typeof value.rules_version !== 'string' ||
    !object(recommendation) ||
    !Array.isArray(routes)
  )
    return false;
  const routeIds = routes.map((route: JsonObject) => route.id);
  if (
    !['recommended', 'insufficient_data', 'no_eligible_route', 'no_routes'].includes(
      enumText(recommendation.status),
    )
  )
    return false;
  if (recommendation.status === 'recommended') {
    if (
      !routeIds.includes(recommendation.route_id) ||
      ![
        'only_eligible_route',
        'severe_miles',
        'high_miles',
        'average_risk',
        'duration',
        'tie_break',
      ].includes(enumText(recommendation.deciding_criterion))
    )
      return false;
  } else if (
    recommendation.route_id !== null ||
    recommendation.deciding_criterion !== null ||
    recommendation.comparison !== null
  )
    return false;
  const comparison = recommendation.comparison;
  if (
    comparison !== null &&
    (!object(comparison) ||
      !routeIds.includes(comparison.runner_up_route_id) ||
      !number(comparison.recommended_value) ||
      !number(comparison.runner_up_value))
  )
    return false;
  const validRoutes = routes.every((route: JsonObject) => {
    if (
      typeof route.eligible !== 'boolean' ||
      !(
        route.rank === null ||
        (Number.isInteger(route.rank) && Number(route.rank) > 0)
      ) ||
      !validSummary(route.summary) ||
      !Array.isArray(route.ineligibility_reasons) ||
      !route.ineligibility_reasons.every(
        (reason: unknown) =>
          object(reason) &&
          ['NO_TRAVEL_CONDITION', 'INSUFFICIENT_WEATHER_DATA'].includes(
            enumText(reason.code),
          ) &&
          Number.isInteger(reason.checkpoint_index),
      ) ||
      !Array.isArray(route.zones) ||
      !route.zones.every(
        (zone: unknown) =>
          validZone(zone) && object(zone) && levels.includes(enumText(zone.risk_level)),
      ) ||
      !Array.isArray(route.checkpoints)
    )
      return false;
    return route.checkpoints.every(validWeather);
  });
  if (!validRoutes) return false;
  return (
    recommendation.status !== 'recommended' ||
    routes.some(
      (route: PreviewRoute) =>
        route.id === recommendation.route_id &&
        route.rank === 1 &&
        isEligibleForRecommendation(route),
    )
  );
}
