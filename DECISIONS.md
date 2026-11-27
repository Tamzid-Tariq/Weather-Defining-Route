# Decision register

Status: **proposed baseline for human review**. This register does not itself constitute the owner's approval. The original assignment and the owner's $0 budget are fixed. All other decisions below become binding when the owner explicitly approves this baseline (record date and commit). Until then, only read-only planning is authorized. Never silently change a decision.

## Fixed constraints

| ID | Decision | Source |
|---|---|---|
| ADR-001 | React frontend, Django backend; original assignment behavior and evaluation criteria | Assignment |
| ADR-002 | Total expenditure $0; no paid services, trial requiring payment, automatic overages or paid fallback | Owner |
| ADR-003 | Human owns specifications, scope, approval, verification and commits; WIP=1 | Owner / workshop |
| ADR-004 | Ranking priority: Severe miles, High miles, average risk, duration | Assignment |

## Proposed baseline decisions

Approval of this baseline adopts the following implementation policies for mock/offline development; live provider work still requires the gates below. OD-09, OD-10 and OD-12 are not assigned in the supplied documents; do not reuse them without checking other existing specifications.

| ID | Decision | Rationale / source of truth |
|---|---|---|
| OD-01 | Continuous wind intervals; overlapping rain/snow boundaries go to higher category; rain >1 and snow >3 only are No Travel | Risk_Engine §4 |
| OD-02 | Sustained wind at 10 m, liquid rain plus showers, snowfall depth; normalize actual reported units; live semantics subject to FT-2 | Risk_Engine §3 |
| OD-03 | Nearest wind hour (ties up); precipitation interval [t−1h,t); no interpolation or clamping | Risk_Engine §8; FT-2 |
| OD-04 | Maximum ordinal hazard; wind-only load overrides; LR-1 ID reported at wind ≥55 | Risk_Engine §5–6 |
| OD-05 | Centered checkpoint zones; same boundaries on map and in metrics | Risk_Engine §9 |
| OD-06 | Strict lexicographic ranking in canonical units, no display rounding in ranking; distance then immutable provider index break exact ties | Risk_Engine §12 |
| OD-07 | Every ETA checkpoint must have complete valid weather; any No Travel excludes; unknown miles never rewarded | Risk_Engine §7, §11 |
| OD-08 | Departures from current time through now + 48h inclusive; UTC internal; client sends explicit offset; no invented data beyond forecast | API_Contract §2–4; FT-2 |
| OD-11 | Slider 0–48h inclusive relative to departure; does not alter ETA recommendation | Risk_Engine §13 |
| OD-13 | Stateless app, best-effort per-instance cache; Vercel candidate for both frontend and Django, conditional on FT-3/FT-5 | Architecture §10, §13 |
| OD-14 | TomTom primary candidate; no automatic alternative provider if gates fail | Architecture §4.2 |
| OD-15 | Proposed dependency allowlist below; local venv + npm, Docker not required | Rules §4 |
| OD-16 | Truck mode, provider default vehicle dimensions/weight; entered cargo is used only for risk; no independent clearance verification | Architecture §6.2 |
| OD-17 | Area grid around union of routes: 25-mile buffer, initial 25-mile cells, double width until ≤200 cells; ETA samples take priority, hard live budgets after FT-2/FT-3/FT-5 | Architecture §8, §10 |
| OD-18 | API validation, response shape, error/status conventions and limits | API_Contract |
| OD-19 | Verification commands, feature transitions and owner-only final approval | Rules; Testing_Standards; feature_list.json |

| OD-12 | Forecast heatmap uses a shared spatial area grid around all returned routes, rendered as translucent MapLibre polygon fills with stable feature IDs. Road-segment coloring is reserved for ETA-based trip risk. Slider updates do not trigger API requests or change route recommendations. | UI_Design §7–8; Architecture §8; API_Contract §3; OD-11; OD-17 |

## Dependency approval proposal (OD-15)

Python 3.12 and Django 5.2 LTS; Node active LTS compatible with selected Vite version; pin exact supported versions in F001, record them before installing. Existing stack: React, TypeScript, Vite, Tailwind CSS, Django REST Framework, MapLibre GL JS. Additional proposed allowlist: requests, pytest, pytest-django, pytest-cov, responses, Ruff, Vitest, ESLint, Prettier, @testing-library/react, jsdom, Playwright (@playwright/test), @axe-core/playwright. Use Python stdlib and existing dependencies for geometry; if a projection library is necessary, ask before adding it. Transitive dependencies via approved lockfiles are permitted after review. Docker Compose and mypy are optional and not approved by default; no Redis, Celery, external database, UI kit, or extra provider without a new decision. Exact versions are not verified yet.

## Feasibility gates (initial state: pending)

| Gate | Evidence required | Blocks |
|---|---|---|
| FT-1 | Key-redacted live TomTom truck requests for representative long-haul pairs: one primary plus up to two alternatives, distinct geometry, positive distance/duration, ETA profile or approved fallback, actual quota/accounting | Live routing/geocoding; release |
| FT-2 | Key-redacted Open-Meteo examples: units, snowfall depth, timestamp semantics, missing data, multi-coordinate limits and accounting, horizon and 429 handling | Live weather; release |
| FT-3 | Free Vercel deployment spike: same-origin Django/Vite, cold starts, worst-case latency, payload/bundle limits; approve ANALYSIS_DEADLINE_S | Production deployment |
| FT-4 | MapLibre/OpenFreeMap style, attribution, area-fill feature-state, WebGL in browser, slider smoothness | Live map integration; release |
| FT-5 | Dated official terms/pricing evidence: assessment eligibility for each provider/host, no payment method or automatic charges, third-party map display and caching rights, attribution; approve bounded quotas | Any live external service use except owner-controlled feasibility probes; release |

The owner runs or explicitly authorizes narrowly scoped feasibility probes only after reviewing no-cost terms for the service being probed. Never print keys. Record test commands with secrets redacted, sample sizes, observed behavior, provider documentation URLs, date, and evidence paths in this register. A successful mock test does not close a live gate. Do not mark a gate passed without owner review. If a provider fails, record the blocker; no silent substitution. No caching of provider data until terms permit it.

Before live weather use, record positive `WEATHER_MAX_BILLABLE_UNITS_PER_ANALYSIS`, `WEATHER_MAX_HTTP_ATTEMPTS`, `WEATHER_CHUNK_SIZE`, and `ANALYSIS_DEADLINE_S` based on actual accounting and runtime. Live analysis requires FT-1, FT-2, FT-3 and FT-5 passed (FT-3 establishes the deadline even for local live analysis); live basemap requires FT-4 and FT-5 passed. Set mock mode otherwise. Owner alone sets `PROVIDER_MODE=live` and `LIVE_GATES_APPROVED` after recording evidence; application fails closed if required gate IDs or limits are absent. Mock and live mode are explicit; no automatic fallback. Quota guards are best-effort and never a substitute for no-charge plans.

## Approval and change log

### HD-03 / FT-5 — Accepted human decision and assessment deployment, 2026-11-27

The account holder explicitly closed FT-5 as **accepted by human** in chat and instructed the agent to record this decision without waiting for agreement clauses or making a legal interpretation. Scope: a non-commercial take-home assessment demo shared with evaluators, with no ads, payments, user accounts, resale or redistribution of TomTom data. The owner confirmed personally registering the free-tier key without a payment card and accepting compliance responsibility. The conditional template sentence about having read the Portal Terms is not treated as a separate factual attestation. This entry records the owner's decision, not an agent legal opinion.

The owner explicitly authorized FT-3 hosted Python feasibility measurements, same-origin static frontend and Django /api routing, deployment changes committed and pushed to a deployment branch, a Vercel deployment, and a smoke test limited to health, one geocode, one full long-haul analysis and local slider updates with no requests. This approval supersedes HD-01's mock-only deployment restriction and the earlier wait for separate release acceptance for this bounded assessment deployment. It does not independently mark F024 or other feature states passing or fabricate unmeasured FT results. Existing FT-1/FT-2/FT-4 local evidence remains recorded under LD-01 and PROGRESS.md; new hosted evidence must be reported for review.

Binding conditions: TOMTOM_API_KEY is supplied privately by the owner through Vercel runtime environment variables, never source, frontend, logs or errors; no paid plans, cards, overages or automatic billing; TomTom route and geocode caching remains disabled (including live frontend search caching), superseding Architecture section 10's proposed TomTom cache TTLs until further owner approval. Open-Meteo weather caching is allowed: exact coordinates, UTC window and all options, 30-minute process-local TTL, no cached provider failures. Keep API throttles and best-effort UTC daily reservations. Inspection found the documented weather cache and daily guards were absent; implement them as required guardrails with existing Django LocMemCache, no dependency or paid storage. Conservative per-process ceilings are 100 TomTom routing attempts/day, 100 search attempts/day and 5,000 reserved Open-Meteo location-day units/day, configurable downward only. Each attempted dispatch and retry counts; instances are ephemeral, so these are not global billing guarantees. Provider no-charge free-tier enforcement remains mandatory.

Preserve the approved 30-second analysis deadline, 50 weather locations/chunk, 12 weather attempts and 1,000 reserved units per analysis; configure the Python function maximum at 35 seconds. FT-3 checks the documented Vercel 4.5 MB response limit: cap hosted encoded analyses at 4,000,000 bytes, raising the existing typed provider failure rather than truncating geometry or returning a platform error. Footer attribution must identify TomTom, Open-Meteo, OpenFreeMap and OpenStreetMap contributors and display: "Assessment demo — not for navigation or dispatch decisions." Stop provider dispatch and report rejected keys, access/terms-related errors or conflicts with these conditions. Do not retry denied TomTom access; a process-local denial latch blocks further attempts until restart. No credentials are read from local .env files on Vercel. No specification, risk threshold, dependency, existing test assertion or unrelated feature change is authorized. Stop after deployment evidence for owner review.

FT-3 observations from the authorized candidate, 2026-11-27: dpl_8VojpHdSJ6XBed2JTt4dh4GEFPN1 READY with no production-domain promotion; deployed Python 3.12 function timeout 35 seconds, 2,048 MB, iad1, packaged output 14,820,337 bytes and build-reported uncompressed size 41.57 MB. First/warm owned health requests returned HTTP 200 in 1.304661/0.813782 seconds. These are observed client timings, not guaranteed cold-start or worst-case latency results. Full gate passes 614 tests; offline synthetic 1,000-checkpoint processing is recorded separately in PROGRESS.md. The owner's dashboard-only key setup remains absent in metadata, so no live geocode or analysis was attempted. FT-5 remains accepted by human; missing secret configuration is not a renewed terms-review condition. Full hosted live smoke and any FT-3 acceptance remain owner review items after key setup.

### HD-02 - Accepted first-deployment static bootstrap exception, 2026-11-26

The owner explicitly approved "Approve protected static bootstrap" after Vercel CLI returned action_required / first_deployment_production for the HD-01 Preview attempt. Scope: one protected static placeholder deployment from the reviewed backend/.cache/vercel-bootstrap candidate using --prod --skip-domain, solely to initialize the new project, followed by the HD-01 protected mock app Preview. The candidate dry manifest has only three files / 606 bytes, no application API, dependencies or secrets. Keep Standard Protection enabled and skip production domain assignment. This is not approval to release the application to Production, enable real providers, promote a domain, incur charges or pass any F024/FT release gate. Record actual target, protection, domain assignment and follow-up Preview results in PROGRESS.md.

### HD-01 - Accepted protected mock hosting feasibility exception, 2026-11-26

The owner explicitly approved "Approve protected Hobby mock feasibility deployment" in chat, including the reviewed backend/.cache/vercel-proposal.json plan. This authorizes a new weather-defining-route Vercel project only on a verified free Hobby team, a protected Preview deployment with explicit mock providers, same-origin Vite/Django services, and hosted synthetic smoke checks. It does not pass F024 or FT-1 through FT-5, authorize production promotion, or enable live routing, weather or basemap providers. Existing release gate status and the $0 constraint remain binding.

Approved implementation paths: vercel.json, backend/requirements.txt, backend/.python-version, .vercelignore, .gitignore, backend/config settings, new offline deployment tests, this decision record and PROGRESS.md. Vercel CLI 67.0.0 may be installed with package scripts disabled in an ignored tool cache, without changing application dependencies or lockfiles. Keep backend-only environment values private, exclude all actual .env files and local runtimes/artifacts from uploads, force hosted DEBUG false and allow only exact configured/platform-injected hostnames. Preserve WSGI live-provider gates and the loopback-only scope of LD-01. The candidate function maximum is 35 seconds around the existing 30-second mock analysis budget; it is subject to actual platform verification, not approval of live production timing.

Account evidence: the authenticated Vercel API returned tamzid-tariqs-projects as active on plan hobby on 2026-11-26. Only the scoped id/slug/plan/status evidence was retained in ignored backend/.cache/vercel-team-evidence.json. Vercel's Hobby plan and services documentation were reviewed; no paid plan, payment requirement, integration, domain purchase or upgrade is authorized. Abort if this account condition changes. Record actual hosted build/runtime, latency, response sizes and protected synthetic UI/API results in PROGRESS.md. No real provider calls are authorized by this exception. Official sources: https://vercel.com/docs/plans/hobby, https://vercel.com/docs/services, https://vercel.com/docs/services/config-reference, https://vercel.com/docs/frameworks/full-stack/django and https://vercel.com/docs/deployment-protection/methods-to-protect-deployments/vercel-authentication.

### WX-01 — Accepted FR-14–18 plan and corridor projection, 2026-11-26

Owner approved the complete FR-14–18 plan and the specific existing browser-test migration in chat. Implement sequentially: checkpoint interaction, comparison, full documented analysis endpoint, corridor area grid/49-hour slider and failure handling. Use stdlib local equirectangular coordinates centred on the route-union midpoint (mean Earth radius 6,371,008.8 m); supported route vertices are within latitude −60°…60°, latitude span ≤30° and unwrapped longitude span ≤60°. Unsupported geometry, including cells that cannot be represented as bounded WGS84 Polygon coordinates at the date line/poles, returns explicit 422. This is a disclosed local sampling approximation, not meteorological interpolation or a clearance guarantee.

Grid policy: 25-mile buffer, 25-mile initial width, double width until ≤200 retained cells; at most 4,096 bounding-box candidates and 2,000,000 segment/cell checks per attempt, checked before enumeration. Retain cells whose rectangles intersect the buffered full route union. Cell order/IDs stay stable across all 49 snapshots. Existing local 30-second, 50-location/chunk, 12-attempt and 1,000-reserved-unit limits remain. ETA weather takes priority; coarsen within this grid policy or return unfetched cells Unknown with a warning. Grid data never changes ETA rankings. No new dependencies, paid services or deployment. Full release gates stay pending. Allowed work includes associated application code, new tests/synthetic fixtures, README/PROGRESS and this projection record in Architecture.md. The approved change to weather-assessment.spec.ts updates the full endpoint/response assertion and scopes checkpoint-table assertions while preserving rendering, selection, overflow, error and network safeguards.

### LD-01 — Accepted local-development exception, 2026-11-26

Owner explicitly approved “Approve and enable the bounded local live app” after reviewing the bounded probe results in chat. Scope: local Django `runserver 127.0.0.1:8000` only; the provider key stays in ignored backend/.env, never frontend configuration. Owner confirmed TomTom Freemium without paid balance/top-ups and non-commercial Open-Meteo eligibility, authorized the bounded probes, approved MapLibre GL JS 6.19.0 plus its lockfile update, and approved FR-08–10 prerequisites and the incremental preview weather-assessment contract. Owner authorizes the agent to record this exception and configure its local values.

Evidence: two future-departure TomTom truck requests each returned three distinct geometries, positive distance/duration and valid cumulative distance/time profiles; one search returned a normalized place. One Open-Meteo multi-location request returned both requested locations in order, 50 UTC hourly slots apiece, `mp/h` wind and `inch` rain/showers/snowfall. Public documentation confirms preceding-hour rain/showers, sustained 10 m wind and unit metadata; conversions honor the actual returned units. OpenFreeMap's public style returned version 8 with 111 layers; its official site specifies free no-key/no-registration access and automatic MapLibre attribution. Actual browser rendering and integrated assessment verification are recorded in PROGRESS.md when executed, not implied by these HTTP probes.

Local limits: 30-second total assessment deadline; at most 50 locations/chunk, 12 weather HTTP attempts and 1,000 conservatively reserved weather units per assessment, including a maximum one retry per chunk on timeout/5xx. Reserve one unit per location per requested UTC day per attempt, a conservative upper bound for this four-variable, one-model request; no required checkpoint is silently omitted. Requests exceeding budget fail with 422. No paid fallback, backend provider-response cache or frontend live-search cache. Normal tests/builds remain explicitly mock and never read the real .env.

This is a narrow exception to the pending live gates for the loopback development app, including the OpenFreeMap basemap. It does not pass FT-1–FT-5 for release, approve hosting, relax the $0 limit, or establish Vercel deadlines. The runtime requires LOCAL_LIVE_APPROVED=1 plus the exact loopback runserver invocation; WSGI/production ignores this exception and still requires the documented gate IDs and limits. Operative TomTom API retention/caching/third-party-map terms and account usage evidence still need final release review; no provider responses are retained as fixtures. URLs reviewed: https://docs.tomtom.com/platform/documentation/my-tomtom/plans-balance-and-top-ups, https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route, https://docs.tomtom.com/search-api/documentation/search-service/fuzzy-search, https://docs.tomtom.com/legal/terms-and-conditions, https://open-meteo.com/en/docs, https://open-meteo.com/en/pricing, https://open-meteo.com/en/terms, https://openfreemap.org/ and https://openfreemap.org/quick_start/.

- Baseline approval: PENDING (owner/date/commit: not recorded).
- Provider gate results: none recorded.
- Runtime versions and live budget values: not yet established.
- Changes: proposed revision of Architecture and Risk Engine plus companion rules, API contract, feature plan and tests. Existing Functional_Requirements.md, Non_Functional_Requirements.md, Technical_Requirements.md, UI_Design.md, AGENTS.md, CLAUDE.md and PROGRESS.md must be reconciled before baseline approval; they were not supplied for this revision.

For every later change record ID, status (proposed/accepted/rejected/superseded), owner, date, reason, affected files/features/tests, and evidence/commit. Only the owner may accept changes. No agent edits to this file without explicit owner instruction.

