# HTTP API contract v1

Status: proposed baseline; changes require owner approval. Risk_Engine.md is authoritative for risk semantics; Architecture.md for boundaries. All endpoints below are same-origin under `/api/v1` and use JSON (UTF-8). No trailing slash; configure Django URLs accordingly. No auth or persistence required for this stateless prototype. Use `Content-Type: application/json` for POST; reject unsupported content types. All examples are synthetic, not provider data.

## 1. Endpoints

| Method | Path | Success |
|---|---|---|
| GET | `/api/v1/health` | 200; process readiness only, no provider calls |
| GET | `/api/v1/places?q=...&limit=5` | 200; geocoded candidates |
| GET | `/api/v1/risk-rules` | 200; versioned risk metadata from backend constants |
| POST | `/api/v1/route-analyses` | 200; route analysis, including valid empty/partial results |

Health: `{"status":"ok"}`. No keys, internal settings or provider health exposed.

Places: trimmed `q` length 3–200, `limit` integer 1–5 (default 5). Response: `{"places":[{"id":"opaque-provider-id","label":"Chicago, IL, USA","coordinates":[-87.6298,41.8781]}]}`. Empty array is valid. No raw provider payload. Client submits selected coordinates and label, not a raw address or provider ID to analysis. Geocoding occurs via this endpoint; the analysis endpoint does not geocode again.

Risk rules: response fields `rules_version` (string, initial `1.0.0`), `levels` (array of `{code, score, label}`, including unknown with null score), `thresholds` (object with `wind`, `rain`, `snow`, each an ordered array of `{level,min,max,min_inclusive,max_inclusive}`; null denotes unbounded and corresponding inclusive flag false), `load_rules` (array `{id, wind_min_mph, wind_max_mph, load_gt_lb, result}`; min inclusive, max exclusive/null unbounded; null load means any), `units` (`{"wind":"mph","rain":"in/hr","snow":"in/hr","load":"lb"}`). Build from risk rules constants, not duplicate tables. Frontend uses metadata for labels/legend only.

## 2. Request

```json
{
  "origin": {"label": "Chicago, IL, USA", "coordinates": [-87.6298, 41.8781]},
  "destination": {"label": "Detroit, MI, USA", "coordinates": [-83.0458, 42.3314]},
  "departure_time": "2026-11-27T08:00:00-06:00",
  "load_weight_lb": 35000,
  "checkpoint_interval_miles": 25
}
```

| Field | Validation |
|---|---|
| origin/destination | Required object, nonblank label ≤200 characters, finite `[longitude, latitude]` (−180…180, −90…90), coordinates must differ; labels are display-only |
| departure_time | Required ISO 8601 timestamp with explicit UTC offset or Z; normalize UTC; must be ≥ injected now and ≤ now + MAX_DEPARTURE_DAYS_AHEAD (default 2 days) |
| load_weight_lb | Required integer ≥0, ≤100000 (proposed input bound, not a legal payload limit); reject booleans, NaN, infinity |
| checkpoint_interval_miles | Integer enum 10, 25, 50; default 25 |

Reject unknown fields and malformed values with 400. UI shows the chosen departure timezone explicitly; handle ambiguous/nonexistent local times by requiring explicit valid offset. No custom vehicle profile input in v1; cargo affects weather risk only. Provider defaults do not guarantee clearance or legal payload. Reject zero/invalid provider route geometry as provider bad response, not a successful route. No fabricated alternatives.

## 3. Response schema

Required top-level fields:

| Field | Type / semantics |
|---|---|
| `analysis_id` | Opaque string, ephemeral; no retrieval endpoint |
| `generated_at` | UTC ISO 8601 timestamp |
| `rules_version` | string |
| `provider_mode` | `live` or `mock`; visibly label mock |
| `request` | Normalized request from §2, departure UTC |
| `routes` | array of 0–3 distinct usable Route objects in immutable provider order |
| `recommendation` | Recommendation object |
| `heatmap` | Heatmap object; null only when zero routes |
| `warnings` | array of Warning objects; empty if none |

Numbers are finite JSON numbers or explicitly nullable; never emit NaN/infinity. Use UTC `Z` timestamps. All coordinates/geometry GeoJSON longitude-first WGS84. Return risk miles and summary precision sufficient to display results; backend ranking uses canonical unrounded values.

### Route

| Field | Type / semantics |
|---|---|
| `id`, `provider_index` | unique string; immutable nonnegative integer from provider order |
| `geometry` | GeoJSON LineString |
| `distance_miles`, `duration_seconds` | positive numbers; duration integer seconds (normalize provider duration once) |
| `arrival_time` | UTC timestamp, last checkpoint ETA |
| `eta_method` | `provider_profile` or `distance_proportional` |
| `checkpoints` | ordered array of Checkpoint; includes origin and destination once |
| `zones` | array of Zone, same length/order as checkpoints |
| `summary` | Summary object below |
| `eligible`, `rank` | boolean; 1-based integer if eligible, otherwise null |
| `ineligibility_reasons` | array of `{code, checkpoint_index}`; index first affected checkpoint; both reasons may apply |
| `warnings` | array of Warning |

Checkpoint:

```json
{
  "index": 1,
  "coordinates": [-87.2, 41.9],
  "distance_miles": 25,
  "eta": "2026-11-27T14:30:00Z",
  "weather": {"wind_mph": 40, "rain_in_hr": 0.1, "snow_in_hr": 0},
  "weather_timestamps": {"wind": "2026-11-27T15:00:00Z", "rain": "2026-11-27T15:00:00Z", "snow": "2026-11-27T15:00:00Z"},
  "risk": {"level": "high", "score": 2, "data_status": "ok", "min_level": "high", "drivers": ["wind"], "load_rule_id": null},
  "missing_reasons": {"wind": null, "rain": null, "snow": null}
}
```

Weather values/timestamps may be null when unavailable (timestamp null if no usable sample). Missing reasons are per variable: null or `PROVIDER_ERROR`, `QUOTA_EXHAUSTED`, `BEYOND_FORECAST_HORIZON`, `INVALID_VALUE`, `NOT_RETURNED`. Risk codes: `low`, `moderate`, `high`, `severe`, `no_travel`, `unknown`. Score 0–4 or null for unknown. Status `ok`, `incomplete`, `missing`. `min_level` known ordinal code or null. `drivers` lists hazard names `wind`, `rain`, `snow` matching known maximum; `load_rule_id` null or `LR-1`, `LR-2`, `LR-3` when applicable, even if not the dominant hazard. Conclusively No Travel with missing variables remains No Travel. Do not omit checkpoint records.

Zone: `{checkpoint_index, start_miles, end_miles, geometry, risk_level}` where geometry is GeoJSON LineString clipped at the centered zone boundaries. Zones partition the full route, share boundary vertices, never overlap in distance; `risk_level` equals checkpoint classification.

Summary: `{risk_miles: {low, moderate, high, severe, no_travel, unknown}, average_risk_score, max_risk_level, data_coverage_ratio}`. All buckets nonnegative and sum to route distance within numerical tolerance; average null if no known miles; max null if no non-Unknown checkpoint; coverage 0–1, known-risk miles / total. Coverage does not determine eligibility. Average with unknown miles is labeled partial. Reasons: `NO_TRAVEL_CONDITION`, `INSUFFICIENT_WEATHER_DATA`.

Recommendation:

```json
{
  "status": "recommended",
  "route_id": "route-1",
  "deciding_criterion": "high_miles",
  "comparison": {"runner_up_route_id": "route-0", "recommended_value": 12.5, "runner_up_value": 20}
}
```

Status is `recommended`, `insufficient_data`, `no_eligible_route`, or `no_routes` per Risk_Engine §12. Non-recommended: route_id, deciding_criterion, comparison all null. Recommended criterion: `only_eligible_route`, `severe_miles`, `high_miles`, `average_risk`, `duration`, `tie_break`. Comparison null for only eligible route or tie_break; otherwise runner-up ID and values in miles, risk score or seconds as appropriate. Use backend unrounded ordering; UI may display higher precision if rounded values tie. No Travel reason takes precedence when describing a route, but both reasons may be returned. `insufficient_data` applies when at least one route is excluded solely for incomplete data; all routes No Travel → `no_eligible_route`.

### Heatmap

A spatial area layer independent of ETA checkpoints. Required when routes exist, even if all cell data is unknown.

```json
{
  "reference_time": "2026-11-27T14:00:00Z",
  "offset_hours": [0, 1, 2],
  "buffer_miles": 25,
  "cell_width_miles": 25,
  "cells": [{"id":"cell-0","center":[-87.3,42.0],"geometry":{"type":"Polygon","coordinates":[[[-87.5,41.8],[-87.1,41.8],[-87.1,42.2],[-87.5,42.2],[-87.5,41.8]]]}}],
  "risk_grid": [["low"],["moderate"],["unknown"]]
}
```

Example is abbreviated; actual `offset_hours` is exactly integers 0…48, `risk_grid` exactly 49 arrays each of length `cells.length`, in stable cell order. Cells are unique area polygons, maximum 200, with stable IDs and center weather samples. Reference time equals normalized departure. Risk code strings only; unknown for unavailable cells. UI uses same risk colors, neutral unknown, and labels sampled resolution; no density-as-weather interpretation. All data returned once; no slider endpoint. No heatmap classification influences trip summaries or recommendation.

## 4. Errors and warnings

Error envelope: `{"error":{"code":"VALIDATION_ERROR","message":"Invalid request.","fields":{"departure_time":["Explicit timezone required."]}},"request_id":"opaque"}`. `fields` optional (validation only). Safe public messages; never provider payload/keys. Warnings: `{code,message,route_id}` where route_id is nullable; use safe text. No HTTP error for successfully analyzed routes with partial weather.

| HTTP | Error code | When |
|---|---|---|
| 400 | VALIDATION_ERROR | Invalid input/JSON/unsupported fields |
| 405 | METHOD_NOT_ALLOWED | Unsupported HTTP method |
| 415 | UNSUPPORTED_MEDIA_TYPE | Non-JSON POST |
| 422 | TOO_MANY_CHECKPOINTS | >1000 ETA checkpoints across routes |
| 422 | WEATHER_BUDGET_EXCEEDED | ETA workload cannot fit approved preflight budget |
| 422 | UNSUPPORTED_GEOMETRY | Geometry outside supported grid/projection scope |
| 429 | RATE_LIMITED | Local best-effort throttling |
| 502 | ROUTING_PROVIDER_ERROR / GEOCODING_PROVIDER_ERROR | Provider failure or invalid response |
| 503 | ROUTING_QUOTA_EXHAUSTED / GEOCODING_QUOTA_EXHAUSTED | Provider quota hit |
| 503 | LIVE_NOT_CONFIGURED | Live mode without required owner-set gate IDs/configuration/limits |
| 500 | INTERNAL_ERROR | Unexpected backend failure (sanitized) |

Set `Retry-After` for 429 and quota 503 when known. Deadline: if routing cannot complete, routing provider error; if weather cannot complete, return known partial data plus missing values. Reserve time to serialize before hosting timeout.

Warning codes: `NO_ROUTES`, `FEWER_ROUTES_THAN_REQUESTED` (1–2 routes), `ETA_APPROXIMATED`, `GEOMETRY_DISTANCE_MISMATCH`, `WEATHER_PARTIAL` (including skipped heatmap cells), `WEATHER_UNAVAILABLE`, `WEATHER_QUOTA_EXHAUSTED`. Zero routes returns no_routes, heatmap null and NO_ROUTES; malformed provider response is 502. Entirely missing ETA weather gives insufficient_data even if heatmap data exists. Use weather warnings for affected ETA and/or grid data; route_id null for global/grid warnings. Map/UI must still display valid partial results.

## 5. Route-only preview (owner-approved incremental interface)

The owner explicitly approved a separate `POST /api/v1/route-previews` interface and UI while bringing FR-04–07 and origin/destination prerequisites forward on 2026-11-26. It does not change the complete analysis response above. Request JSON and validation are identical to §2. By default this endpoint performs routing, checkpoint sampling, centered geometry zones and ETA calculation only: no weather requests, risk classification, eligibility, ranking, recommendation or heatmap.

Success (200): `{provider_mode, assessment, request, routes, warnings}`. `provider_mode` is `mock` or `live`; `assessment` is `not_performed` in the default route-only mode; `request` is normalized §2 JSON. Each route contains `id`, `provider_index`, `geometry`, `distance_miles`, `duration_seconds`, `arrival_time`, `eta_method`, `checkpoints`, `zones`, `warnings` as in §3, with weather/risk/summary/eligibility/rank fields absent. Each checkpoint contains only `index`, `coordinates`, `distance_miles`, `eta`. Each zone contains only `checkpoint_index`, `start_miles`, `end_miles`, `geometry`. Warnings here are arrays of code strings: global `NO_ROUTES` or `FEWER_ROUTES_THAN_REQUESTED`; per-route `GEOMETRY_DISTANCE_MISMATCH`, `ETA_APPROXIMATED`. Zero routes is a valid empty result, with `NO_ROUTES`.

Errors use the §4 envelope, including `request_id` and optional validation `fields`. Invalid JSON/fields: 400 `VALIDATION_ERROR`; unsupported media: 415 `UNSUPPORTED_MEDIA_TYPE`; unsupported method: 405 `METHOD_NOT_ALLOWED`; total checkpoints >1,000: 422 `TOO_MANY_CHECKPOINTS`; unavailable/bad routing or search: 502 `ROUTING_PROVIDER_ERROR` / `GEOCODING_PROVIDER_ERROR`; provider quota: 503 `ROUTING_QUOTA_EXHAUSTED` / `GEOCODING_QUOTA_EXHAUSTED`; incomplete live setup: 503 `LIVE_NOT_CONFIGURED`; unexpected failure: 500 `INTERNAL_ERROR`; own limit: 429 `RATE_LIMITED` with `Retry-After`. Preview 3/min and search 15/min are best-effort per-instance limits, not billing safeguards. Responses are `Cache-Control: no-store`. No silent live-to-mock fallback, raw provider errors or credentials.

The existing places response remains unchanged; `X-Provider-Mode: mock|live` identifies its source without changing its JSON schema. Mock search offers only Chicago/Detroit, and mock routing supports only that exact pair in either direction. Routes are fictional, hand-authored development examples; the UI labels them as mock. Other coordinates return no sample routes. Live search/preview require explicit live mode, FT-1/FT-5 approvals and the server-side key. This narrower preview does not activate live weather or waive full-analysis gates. The UI displays “No weather assessment”, continuous-driving ETAs and the truck-profile limitations.

### Optional ETA-weather assessment (owner-approved extension, 2026-11-26)

`POST /api/v1/route-previews?assessment=weather` uses the same strict trip JSON. The owner approved the FR-08–10 prerequisites needed for FR-11/FR-12 and this incremental response, with heatmap/slider deferred. Omitted query preserves the route-only response above; unknown, repeated or other query values return 400. The complete `/route-analyses` contract remains unchanged and is not implemented by this endpoint.

Assessed responses set `assessment: "performed"`, add `rules_version` and the §3 `recommendation`, and extend every checkpoint with §3 weather, per-variable sample timestamps/missing reasons and risk. Each route adds §3 `summary`, `eligible`, `rank`, and `ineligibility_reasons`; each centered zone adds its checkpoint's `risk_level`. Ranking uses unrounded canonical distances; all incomplete ETA data and No Travel conditions exclude a route. No heatmap or slider data is present. `GET /api/v1/risk-rules` returns the same canonical threshold/load-rule metadata used by the classifier, without provider access.

Global warning arrays remain code strings; assessed mode additionally permits `WEATHER_PARTIAL`, `WEATHER_UNAVAILABLE` and `WEATHER_QUOTA_EXHAUSTED`. Partial/missing forecasts return 200 with explicit unknown values, never a fabricated Low classification. Preflight failures return 422 `WEATHER_BUDGET_EXCEEDED` before weather I/O. The shared, entirely synthetic assessed example is `contracts/route-assessment.json`.

Live responses additionally expose `map_style: "local" | "openfreemap"`. This selects a fixed public style, never an arbitrary URL or credential. OpenFreeMap is enabled only under the approved LD-01 loopback exception or recorded FT-4/FT-5 gates. LD-01 also authorizes bounded local live routing/weather with the recorded limits; normal hosting gates remain pending. Provider-response caching stays disabled, all responses are no-store, and explicit mock mode continues to use labelled fictional weather/routes without external traffic.

## 6. Contract governance

Shared synthetic JSON examples under `contracts/` are consumed by backend and frontend tests. F003 establishes verification tooling; F014 establishes complete analysis fixture and schema conformance. Add fixtures incrementally per feature; no provider calls in CI. Changing fields, enum values or semantics requires human approval and coordinated backend, frontend, tests and docs. Do not create undocumented endpoints. Release verifies provider attribution and terms and displays limitations (weather decision support, not certified safe travel).
