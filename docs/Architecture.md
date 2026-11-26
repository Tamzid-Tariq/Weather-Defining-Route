# Architecture

> Status: Proposed baseline for human approval. `../DECISIONS.md` controls approvals and feasibility gates.

## 1. Purpose

Describes the structure of the Weather-Aware Truck Routing application: components, responsibilities, data flow, caching, deployment, and the boundaries that keep the code modular (NFR-06), cheap (NFR-01), and secure (NFR-02).

Related documents: `Risk_Engine.md` (all risk logic), `API_Contract.md` (HTTP interface), `UI_Design.md`, `Testing_Standards.md`, `Rules.md`.

## 2. Scope

**In scope:** everything in `Functional_Requirements.md` (FR-01…FR-18) and `Non_Functional_Requirements.md` (NFR-01…NFR-11).

**Explicit non-goals (v1):**
- No user accounts, saved trips, or server-side persistence of trips.
- No driver hours-of-service, rest breaks, fuel stops, or independent vehicle-specific bridge/tunnel clearance verification. ETAs assume continuous driving as returned by the routing provider.
- No live/real-time re-routing. The app analyzes a planned departure.
- No weather conditions beyond wind, rain, and snow.
- No dark mode, i18n, or imperial/metric toggle (units are fixed: miles, mph, in/hr, lb).
## 3. System context

```mermaid
flowchart LR
  subgraph Browser
    UI[React + TS + Tailwind<br/>MapLibre GL JS]
  end
  subgraph Vercel
    API[Django + DRF<br/>/api/v1/*]
  end
  UI -- same-origin /api/v1 --> API
  API -- key server-side --> TT[(TomTom<br/>Routing + Search)]
  API --> OM[(Open-Meteo<br/>forecast)]
  UI -- tiles, no key --> OFM[(OpenFreeMap tiles)]
```

Key properties:
- The browser **never** talks to TomTom or Open-Meteo. Only the backend does (NFR-02).
- In approved live mode the browser talks directly only to OpenFreeMap for external map resources (no credential involved); mock mode uses local style/fixtures only.
- Frontend and backend are served from the **same origin** (`/api/*` rewritten to Django), so no CORS surface is needed in production. Local dev uses the Vite dev-server proxy.
## 4. Technology mapping

Proposed mapping to reconcile with `Technical_Requirements.md` before approval:

| Concern | Technology | Where it lives |
|---|---|---|
| UI | React + TypeScript + Vite + Tailwind CSS | `frontend/` |
| Map | MapLibre GL JS + OpenFreeMap tiles (live pending FT-4/FT-5) | `frontend/src/features/map`, `heatmap` |
| API | Django + Django REST Framework | `backend/` |
| Routing | TomTom Routing (**pending feasibility, FT-1**) | `backend/apps/routing` |
| Geocoding | TomTom Search | `backend/apps/geocoding` |
| Weather | Open-Meteo | `backend/apps/weather` |
| Tests | pytest · Vitest · Playwright | see `Testing_Standards.md` |
| CI/CD | GitHub Actions | `.github/workflows/` |
| Hosting | Vercel (pending FT-3/FT-5) | root `vercel.json` |

### 4.1 Gaps that need approval (OD-15)

`AGENTS.md` forbids unapproved dependencies. The following are *not* in `Technical_Requirements.md` but are likely needed. None may be added until approved:

| Proposed | Why | Alternative if rejected |
|---|---|---|
| Docker Compose (`make up`, NFR-07) | Reproducible dev environment | Documented `venv` + `npm ci` with pinned versions in `make setup` |
| `requests` (backend HTTP client) | Timeouts, retries, mocking | stdlib `urllib` (more boilerplate) |
| `pytest-django`, `pytest-cov`, `responses` (or `requests-mock`) | Django tests, coverage, HTTP mocking | Hand-rolled fakes via provider interfaces |
| `ruff` (lint + format), `mypy` | Python quality gates | `flake8`/none |
| `eslint`, `prettier` (Vite template default ESLint) | TS quality gates | — |
| `@testing-library/react`, `jsdom` | Component tests with Vitest | Test pure logic only |
| `@axe-core/playwright` | Automated a11y checks (NFR-11) | Manual a11y checklist |
| Python 3.12, Django 5.2 LTS, Node active LTS (pinned in `.nvmrc`, `.python-version`) | Reproducibility | — |

No state-management library, icon library, or UI kit is proposed: use React built-ins, inline SVG icons, and Tailwind.

### 4.2 Provider feasibility tests (required before building on them)

Results go in `DECISIONS.md`; recorded (key-redacted) responses become test fixtures.

| ID | Question | Pass criteria |
|---|---|---|
| **FT-1** | Does TomTom truck routing return one primary plus up to two alternatives, full geometry, and a usable cumulative-time profile (e.g. guidance offsets and elapsed times, if supported) for representative long-haul pairs with `travelMode=truck` and future `departAt`? | 3 distinct total routes on representative feasible pairs; usable geometry/duration; validate cumulative profile or explicitly accept fallback; verify cost/accounting |
| **FT-2** | Open-Meteo: multi-location batching limits, exact variable names, response units/conversions, rain+showers semantics, snowfall depth, hourly timestamp semantics, multi-location usage accounting, forecast limits, 429 behavior | One request can cover a chunk of checkpoints; values match `Risk_Engine.md` §3 |
| **FT-3** | Vercel: Django as a Python function — cold start, max duration vs worst-case analysis latency, bundle size | Bounded worst-case latency and response/bundle sizes fit the eligible free plan; confirm same-origin routing, and free-plan terms in FT-5 |
| **FT-4** | MapLibre + OpenFreeMap style loads; corridor fill paint supports `feature-state`; WebGL works in headless Playwright | Slider-driven updates visually correct and smooth |
| **FT-5** | Terms review: TomTom results displayed on a non-TomTom map; caching of responses; Open-Meteo free-tier non-commercial use + attribution; OpenFreeMap attribution; Vercel free-plan eligibility for this hiring assessment | No violation; attribution text defined in `UI_Design.md` before approval |



## 5. Repository layout

```
.
├── AGENTS.md  CLAUDE.md  PROGRESS.md  DECISIONS.md  feature_list.json  Makefile  init.sh
├── docs/                         # human-approved specifications
├── backend/
│   ├── manage.py
│   ├── config/                   # settings, urls, wsgi
│   ├── apps/                     # plain Python packages (not all are Django apps)
│   │   ├── api/                  # DRF views, serializers, throttles, exception handler
│   │   ├── analysis/             # use-case orchestration (the only place pipelines are wired)
│   │   ├── risk/                 # PURE: thresholds, classification, load rules, summaries, ranking
│   │   ├── geo/                  # PURE: distance, interpolation, checkpoint sampling, ETA
│   │   ├── routing/              # RoutingProvider interface + TomTom adapter
│   │   ├── weather/              # WeatherProvider interface + Open-Meteo adapter, time alignment
│   │   └── geocoding/            # GeocodingProvider interface + TomTom Search adapter
│   └── tests/{unit,integration,fixtures}/
├── frontend/
│   ├── src/
│   │   ├── app/                  # shell, providers, top-level state
│   │   ├── api/                  # typed fetch client, types mirroring API_Contract
│   │   ├── features/{planner,results,map,heatmap}/
│   │   ├── domain/               # risk-level metadata (labels, order, colors) — NO thresholds
│   │   ├── components/           # shared primitives (Button, Badge, BottomSheet, Slider)
│   │   └── lib/                  # formatting, a11y helpers
│   ├── e2e/                      # Playwright
│   └── vite.config.ts
├── contracts/                    # shared example JSON used by backend AND frontend tests
└── .github/workflows/ci.yml
```

## 6. Backend architecture

### 6.1 Layering and dependency direction

```
api  →  analysis  →  { routing, weather, geocoding }  (adapters, I/O)
                  →  { geo, risk }                    (pure functions, no I/O)
```

- `risk/` and `geo/` import **nothing** from Django, `requests`, the clock, or the filesystem. They take values and return values. This makes the 40 %-weighted logic trivially testable and deterministic.
- `analysis/` is the only module that knows the pipeline order and talks to adapters.
- `api/` validates input (DRF serializers), calls exactly one `analysis` function, and serializes output. No business logic in views.
- Time is injected (`now: datetime` parameter or a `Clock` object); never call `datetime.now()` inside `risk/` or `geo/`.
### 6.2 Provider interfaces

```python
class RoutingProvider(Protocol):
    def get_routes(self, origin: Coord, destination: Coord,
                   depart_at: datetime, truck_profile: TruckProfile, max_routes: int = 3) -> list[ProviderRoute]: ...

class WeatherProvider(Protocol):
    def get_hourly(self, points: Sequence[Coord], start: datetime,
                   end: datetime) -> dict[Coord, HourlySeries | WeatherFailure]: ...

class GeocodingProvider(Protocol):
    def search(self, query: str, limit: int) -> list[Place]: ...
```

Adapters translate provider payloads into internal dataclasses and **map provider failures to typed exceptions** (`ProviderTimeout`, `ProviderQuotaExhausted`, `ProviderBadResponse`). Nothing above the adapter sees provider JSON.

`ProviderRoute` = `{provider_index, geometry: list[Coord], distance_m, duration_s, progress: list[(offset_m, elapsed_s)]}`. Coordinates are WGS84; GeoJSON is longitude-first. `TruckProfile` v1 uses truck travel mode and provider defaults (OD-16); cargo weight affects risk only, never substitute it for gross vehicle weight. Explicitly disclose unverified truck-specific restrictions.

### 6.3 Analysis pipeline

| # | Step | Module | FR |
|---|---|---|---|
| 1 | Validate selected geocoded coordinates and trip request | `api` | FR-01…04 |
| 2 | Fetch up to 3 routes (departure-aware) | `routing` | FR-05 |
| 3 | Reconcile geometry length with provider distance | `geo` | FR-06 |
| 4 | Sample checkpoints at selected interval (origin, every N mi, destination) | `geo` | FR-06 |
| 5 | Compute ETA per checkpoint from cumulative-time profile | `geo` | FR-07 |
| 6 | Construct separate spatial corridor grid; collect de-duplicated checkpoint and grid coordinates | `analysis` | — |
| 7 | Fetch hourly weather for window, in chunks, via cache | `weather` | FR-08, FR-18 |
| 8 | Align weather to ETA; classify per checkpoint (incl. load rules) | `weather`, `risk` | FR-09, FR-10 |
| 9 | Align hourly grid weather; compute 49 corridor snapshots | `weather`, `risk` | FR-16, FR-17 |
| 10 | Attribute distance zones; summarize risk-distance | `risk` | FR-11 |
| 11 | Apply eligibility; rank; build recommendation | `risk` | FR-12 |
| 12 | Serialize response | `api` | FR-13…16 |

Failure handling per step is defined in §9.

### 6.4 Checkpoint sampling and ETA (summary)

- Distances use geodesic (haversine) cumulative length along the geometry, then are reconciled with the provider's `distance_m`. Always scale cumulative geometry positions to the provider total; warn with `GEOMETRY_DISTANCE_MISMATCH` if discrepancy exceeds 1 %. Reject non-finite, zero-length or invalid geometry/duration; do not invent routes.
- Checkpoints are at 0, N, 2N, … and the final point is **always** the destination (even when it is closer than N to the previous one).
- ETA(checkpoint) = `depart_at` + elapsed seconds interpolated from the provider's cumulative `(offset_m, elapsed_s)` profile. If the profile is absent or fails monotonicity/range validation, fall back to `elapsed = (d / D) × duration_s` and add a warning `ETA_APPROXIMATED`.
- Cap: at most 1,000 checkpoints per request across all routes. Beyond that → HTTP 422 `TOO_MANY_CHECKPOINTS` (suggest a larger interval). Deduplicate endpoint at exact multiples. Use 1 mile = 1609.344 m.
## 7. Frontend architecture

- **Single page**, no client-side router needed. Layout: planner/results panel + map (see `UI_Design.md`).
- **State:** one `useReducer` in `app/` holding `{form, analysisStatus, analysis, selectedRouteId, selectedCheckpoint}`.
- **Slider state is deliberately separate** (a tiny store read via `useSyncExternalStore`, or a ref + subscription) so that moving the slider re-renders only the slider label/readout and imperatively updates the map. The result list and map component tree **must not** re-render on each slider tick (NFR-04).
- **Map layer specs are built by pure functions** (`buildRouteLayers(analysis)`, `buildHeatmapFeatures(...)`) that are unit-tested without WebGL. A thin `MapController` applies them to MapLibre.
- **Heatmap updates use `setFeatureState`** on pre-built spatial grid polygons using a fill-color expression (no per-tick `setData`, no weather or analysis network calls) and are batched in a `requestAnimationFrame`.
- **Risk-level metadata** (name, order, color, icon, text) lives in `domain/risk.ts`. **Thresholds are never duplicated on the client**; the legend reads them from `GET /api/v1/risk-rules`.
- MapLibre is loaded as a **lazy chunk** to keep first paint fast.
## 8. Data flow for the slider (NFR-04, NFR-05)

Owner-approved implementation plan WX-01 (2026-11-26): use a local equirectangular projection about the route-union midpoint with mean Earth radius 6,371,008.8 m. Supported route vertices: latitude −60°…60°, latitude span ≤30°, unwrapped longitude span ≤60°. Reject unsupported date-line/polar cell representations explicitly with 422 rather than generating misleading Polygon geometry. This is a local metric sampling approximation. Before each doubling-width attempt, bound enumeration to 4,096 bounding-box cells and 2,000,000 segment/cell intersection checks. Cell rectangles intersect the 25-mile buffered full path, not merely its vertices or endpoint line; stable sorted grid indices identify cells. Retain at most 200 cells, starting at 25-mile width. Weather uses the existing approved local limits, reserves ETA work first, and leaves unfetched grid cells Unknown. No new projection dependency or increase in provider budgets.

1. One `POST /api/v1/route-analyses` returns ETA checkpoints and centered route zones, plus one shared spatial grid (`heatmap` in `API_Contract.md`). Use a deterministic regular grid in a documented local metric approximation (e.g. equirectangular about the route-union midpoint, with an explicit supported geographic extent), retaining cells whose projected geometry intersects a 25-mile buffer around the union of route geometries. Record projection, extent limits and approximation in the F013 plan for owner approval before coding; no unapproved projection dependency. Bound candidate enumeration before generating cell geometries. Sample each cell center, initially 25-mile cell width; double width until at most 200 cells remain. Use stable cell IDs, deduplicate across routes, and disclose effective resolution. Handle longitude wrapping or reject unsupported geometry explicitly. OD-17 governs these proposed limits.
2. Weather acquisition covers the checkpoint and grid coordinates; required UTC window is defined in `Risk_Engine.md` §8 (through latest arrival or departure +48 h, with alignment padding). Request only available forecast slots. Keep ETA risk independent of grid coverage.
3. Return 49 hourly risk snapshots indexed by cell ID/order; render a translucent area-based risk heatmap (not density weighting or road lines). Unknown cells use a neutral no-data style. A coarse sampled-cell approximation is acceptable; label it clearly, do not claim meteorological interpolation.
4. Slider updates read preloaded data, batch `setFeatureState` updates with `requestAnimationFrame`, and do not request weather/analysis data or change trip rankings. Basemap tile requests from unrelated map navigation are outside this assertion.
5. Form edits invalidate or mark previous results stale; only explicit Analyze submits a new request.
## 9. Error handling and graceful degradation

| Failure | Behavior |
|---|---|
| Routing provider down / bad response | `502 ROUTING_PROVIDER_ERROR`; UI shows retry state; nothing partial is shown |
| Routing quota exhausted | `503 ROUTING_QUOTA_EXHAUSTED` with `Retry-After` when known |
| Valid zero-route result | `200`, empty routes, recommendation `no_routes`, warning `NO_ROUTES` |
| Fewer than 3 routes (1 or 2) | `200`, return what exists + `FEWER_ROUTES_THAN_REQUESTED` warning (FR-05 "when available") |
| Weather chunk fails / times out (after 1 retry) | Affected checkpoints get `data_status="missing"`, risk `unknown`; warning `WEATHER_PARTIAL` |
| Weather entirely unavailable | `200`, all checkpoints `unknown`, recommendation `insufficient_data`, warning `WEATHER_UNAVAILABLE` |
| Weather quota exhausted (HTTP 429 or provider message) | Serve cached data where available; remaining checkpoints `unknown`; warning `WEATHER_QUOTA_EXHAUSTED` (NFR-09) |
| Individual weather variable missing/invalid | Checkpoint `data_status="incomplete"` (or `missing` if none valid); Unknown unless conclusively No Travel; never classified Low (NFR-10) |
| Own rate limit hit | `429 RATE_LIMITED` with `Retry-After` |

Missing weather is **never** converted to zero or a risk score, never counted as Low, and never rendered as "safe" (NFR-10; `Risk_Engine.md` §7).

## 10. Caching and quota strategy (NFR-01, NFR-05, NFR-09)

| Data | Key | TTL | Notes |
|---|---|---|---|
| Geocode | exact canonical query + limit + provider/options | 24 h | Confirm provider terms allow caching (FT-5) |
| Route | provider + exact canonical coordinates + UTC departure instant + full truck profile + routing options + max routes | 10 min | Only if terms allow |
| Weather | provider + exact canonical coord + UTC window + variables + units/model options | 30 min | Exact deduplication only; no unapproved location snapping |

Additional quota protections:
- Weather requests are **chunked** (multi-location per HTTP request; size set from FT-2) and run with a small thread pool (default 4) with per-request timeout (default 8 s) and at most **one** retry on timeout/5xx within remaining deadline and budget. Never retry on 4xx. Live calls require human-approved FT gates and a total deadline below hosting limit.
- DRF `AnonRateThrottle`/`ScopedRateThrottle` per IP (defaults: analysis 3/min, geocode 15/min; configurable).
- Frontend: geocode autocomplete is debounced (300 ms), requires ≥ 3 characters, cancels in-flight requests, and caches results in memory per session.
- Use best-effort daily guards; they are not global billing safeguards. Enable only free plans that cannot incur charges, no automatic billing/overages, no paid fallback. Verify provider accounting (including multi-location forecasts) in FT-1/FT-2/FT-5. Before any live weather analysis, enforce human-approved limits `WEATHER_MAX_BILLABLE_UNITS_PER_ANALYSIS`, `WEATHER_MAX_HTTP_ATTEMPTS` and `ANALYSIS_DEADLINE_S`; fail closed if unavailable. Prioritize checkpoint weather over corridor cells; if the remaining budget is insufficient for the heatmap, coarsen within the specified grid policy or leave unfetched cells Unknown with `WEATHER_PARTIAL`. Never omit required ETA checkpoints silently. If the ETA workload cannot fit the preflight budget, return 422 `WEATHER_BUDGET_EXCEEDED` and suggest a larger interval/shorter trip. Count retries against budget. No more than 1,200 unique locations (1,000 checkpoints + 200 cells) before stricter provider caps. Reserve budget atomically before concurrent dispatch; use bounded worker completion time and do not allow retries after the deadline. If ETA data is already available from cache, budget only uncached work. Coarsening may reduce cells but must retain the corridor; if still over budget, return unfetched cells as Unknown.
**OD-13 — Cache backend on Vercel.** Serverless instances are ephemeral, so `LocMemCache` is per-instance and best-effort only. Correctness must never depend on a cache hit. A shared cache (Redis, etc.) would be a new, possibly paid, dependency and is **not proposed**. Confirm best-effort caching is acceptable; no database is needed in v1 (Django runs without models; dev may use SQLite for admin-free defaults).

## 11. Security (NFR-02)

- `TOMTOM_API_KEY` exists only as a backend environment variable (Vercel project settings; local `.env`, git-ignored). `.env.example` contains placeholders only.
- Provider URLs include the key as a query parameter → **redact** URLs/params from logs, exception messages, and error responses (`Rules.md` R-SEC-03).
- The frontend bundle contains no secrets; CI scans `frontend/dist/` and tracked changes for credential patterns and a synthetic sentinel key; real secrets are not needed in CI.
- Inputs validated by DRF serializers (types, ranges, enums). No raw user text is forwarded to providers except the geocode query (length-limited, URL-encoded by the HTTP client).
- Django `DEBUG=False` in production; `ALLOWED_HOSTS` set; no stack traces in responses.
## 12. Configuration

| Variable | Scope | Purpose |
|---|---|---|
| `TOMTOM_API_KEY` | backend, secret | Routing + Search |
| `DJANGO_SECRET_KEY` | backend, secret | Django signing |
| `DJANGO_DEBUG` | backend | `0` in prod |
| `DJANGO_ALLOWED_HOSTS` | backend | Host allow-list |
| `OPEN_METEO_BASE_URL` | backend | Defaults to the public forecast endpoint |
| `WEATHER_CHUNK_SIZE`, `WEATHER_TIMEOUT_S`, `WEATHER_CACHE_TTL_S` | backend | Tuning knobs |
| `MAX_DEPARTURE_DAYS_AHEAD` | backend | Default 2 days (OD-08); verify FT-2 |
| `WEATHER_MAX_BILLABLE_UNITS_PER_ANALYSIS`, `WEATHER_MAX_HTTP_ATTEMPTS`, `ANALYSIS_DEADLINE_S` | backend | Required positive live limits, set by approved feasibility results |
| `PROVIDER_MODE` | backend | `mock` in tests/dev until approved; `live` only after gates |
| `LIVE_GATES_APPROVED` | backend | Owner-set comma-separated passed FT IDs; live analysis requires FT-1/2/3/5; production requires all five. Not proof by itself; actual evidence in DECISIONS.md |
| `VITE_API_BASE` | frontend, public | Defaults to `/api/v1` |

Frontend env vars (`VITE_*`) are public by definition; never place a secret in one.

## 13. Environments and deployment

- **Local:** `make setup` → `make up` (documented venv + npm; Docker Compose is optional and requires approval). Frontend on Vite dev server proxying `/api` to Django.
- **CI:** GitHub Actions runs `make lint`, `make test`, `make build`, `make e2e` (provider calls fully mocked; **no secrets in CI**).
- **Production:** Vercel serves the static Vite build and routes `/api/*` to Django running as a Python function (subject to FT-3). Live hosted app requires `TOMTOM_API_KEY`, Django settings and the approved live limits; no paid add-ons. If FT-3 or FT-5 fails, pause deployment and obtain human approval for an alternative.
- **Cost (NFR-01):** only eligible free tiers; no paid add-ons, no card-required services activated. Every new external service requires human approval.
## 14. Traceability: requirement → component

| Requirement | Primary component(s) |
|---|---|
| FR-01…04 | `frontend/features/planner`, `api` serializers |
| FR-05 | `routing`, `analysis` |
| FR-06, FR-07 | `geo` |
| FR-08, FR-18 | `weather`, `analysis` (degradation) |
| FR-09, FR-10, FR-11, FR-12 | `risk` |
| FR-13…16 | `frontend/features/{results,map,heatmap}` |
| FR-17 | `risk` (grid) + `frontend/features/heatmap` |
| NFR-02 | adapters, config, CI secret scan |
| NFR-04, NFR-05 | §7, §8 |
| NFR-06 | §6.1 layering, `Rules.md` |
| NFR-07 | `make setup/up`, pinned versions, lockfiles |
| NFR-08 | `Testing_Standards.md` |
| NFR-09, NFR-10 | §9, §10, `Risk_Engine.md` §7 |
| NFR-11 | `UI_Design.md` |

## 15. Decision references (approval tracked in DECISIONS.md)

| ID | Decision | Proposal |
|---|---|---|
| OD-13 | Cache/persistence on Vercel | Best-effort in-memory cache, no DB |
| OD-14 | Routing fallback if FT-1 fails | None approved; human must choose |
| OD-15 | New dependencies / Docker | See §4.1 table |
| OD-16 | Truck profile parameters | Truck mode, provider defaults; cargo for risk only |
| OD-17 | Corridor area, sampling and live budgets | §8 and §10; validate FT-2/FT-4 |
