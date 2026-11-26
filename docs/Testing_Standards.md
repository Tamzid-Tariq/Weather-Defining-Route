# Testing and verification standards

Status: proposed baseline; owner approval in `../DECISIONS.md` required. Tests prove behavior, not merely that code executes. No live external API or tile requests in automated tests or CI; use synthetic or legally retained, key-redacted fixtures and deterministic injected clocks. Live feasibility checks are separate owner-authorized activities.

## 1. Standard commands (repository root)

Use a POSIX shell (WSL2 acceptable on Windows), Python venv and locked npm dependencies. F001 establishes initialization and startup; F002 establishes lint/test/build; F003 establishes E2E and complete verification. Until each exists, record unavailable commands, not a fabricated pass. `make up` runs frontend and backend for local development, not part of `make verify` (which manages its own temporary test processes).

| Command | Contract |
|---|---|
| `make setup` | Reproduce local environment using pinned versions, Python lock and npm ci; no paid services; install dependencies only with owner-approved network access |
| `make up` | Run Django and Vite with mock providers by default; same-origin Vite proxy |
| `make lint` | Ruff check + format check, frontend ESLint, Prettier check, TypeScript typecheck; no auto-fixes |
| `make test` | Backend pytest and frontend Vitest in non-watch mode |
| `make build` | Django system checks in test configuration and production frontend build; credential-pattern/synthetic sentinel scan of frontend/dist and tracked changes |
| `make e2e` | Playwright using automatically started local mock app, local map style/fixtures; teardown on completion |
| `make verify` | Fail-fast sequence lint → test → build → e2e; nonzero on any required failure |

Targets must propagate exit codes. Do not silently ignore failures (`|| true`, swallowed exit statuses, skipped tests). CI runs locked setup and make verify, with synthetic secrets and explicit mock mode. Playwright browser binaries installed during approved setup/CI provisioning, not downloaded during tests. Coverage reports are informative; target ≥90% branch coverage in pure risk code and ≥85% line coverage in geo code by release, but required test vectors cannot be replaced by coverage statistics. Coverage tooling must be configured for reproducible reporting; release fails below targets unless owner explicitly revises this policy.

## 2. Test organization and feature commands

- Backend: `backend/tests/unit/`, `backend/tests/integration/`, `backend/tests/fixtures/`. From repo root after activating `.venv`, use `python -m pytest backend/tests/... -q`; configure pytest root import path for `backend/` and Django settings. No network in unit/integration tests; mock provider interfaces or HTTP with responses.
- Frontend: colocate pure/component tests under `frontend/src/` (`*.test.ts`/`*.test.tsx`), use `npm --prefix frontend run test -- --run <filename>` for targeted tests. `test` script invokes `vitest`; `make test` adds `--run`.
- E2E: `frontend/e2e/` and `frontend/playwright.config.ts`; command `npm --prefix frontend run e2e -- <filename>`; script invokes `playwright test`. Use explicit selectors, no arbitrary sleeps; assert actual UI and API behavior. Tests may use a local deterministic vector style/tiles or empty style, not OpenFreeMap servers. WebGL rendering evidence requires browser capable of rendering it; a mocked map alone cannot pass map acceptance criteria.
- `contracts/`: shared synthetic examples for backend and frontend, including partial/no-travel/no-route cases. Fixtures are never silently used when live providers fail. Test time fixed relative to synthetic departure; no dependence on actual calendar day.

## 3. Required test matrix

| Area | Required coverage |
|---|---|
| Input | Required/unknown fields, bad JSON, unsupported content type/method, invalid coordinates/identical endpoints, load limits incl. booleans, intervals/default, offsets, past and >48h departures, timezone conversion; injected clock |
| Risk | All §14 Risk_Engine vectors, exact rain/snow boundaries, fractional wind, strict load thresholds, LR-1 reporting, multiple hazards/drivers, invalid fields, known No Travel with missing weather, monotonicity only for valid complete weather |
| Geometry | Curved path not straight line, exact multiples and short trips, origin/destination once, residual segment, provider vs geometry length scaling, duplicate vertices, invalid/zero length, 1000 checkpoint cap, correct units; centered zones partition full route and clipped geometry matches risk buckets |
| ETA | Cumulative profile interpolation, monotonic offsets/time, exact endpoint duration, malformed/absent profile fallback warning, UTC rollover and DST offset handling |
| Weather | Wind nearest (tie up), rain/snow next interval incl. exact hour, conversions incl. cm snowfall, both rain components required, invalid/unknown units, correct window through latest arrival or departure+48h plus alignment slot, missing timestamps/horizon, batch dedup/order, cache-key isolation, quota/timeout/deadline and no 4xx retries |
| Routing | Up to three distinct routes, zero valid result, one/two routes, malformed payload error, immutable index, exact departure and full profile options in cache key, cargo never used as gross vehicle weight |
| Summary/rank | Worked example 1.125, sum of buckets, partial averages/null, 80% and 99% incomplete exclusion, all unknown, known No Travel precedence, mixed reasons, exact ties and shuffled inputs, near-equal unrounded scores/durations, zero routes, criterion explanation |
| Analysis API | End-to-end orchestration using fake providers; complete/partial/zero-route responses, stable contract, sanitized errors, 429/503/422, live-mode fail-closed without gates, hard per-analysis budgets and retries, no provider requests from health/risk-rules |
| Heatmap | Regular area grid, buffer coverage and coarsening, ≤200 cells and stable IDs, 49 rows aligned to cell order, unknown cells, departure reference, identical classifier but independent from trip ranking; budget prioritizes ETA points |
| UI | Valid trip submission; loading, empty/error/partial states, all alternatives, visible recommendation reasoning, checkpoint ETA/weather/risk, centered zone colors and non-color legend, forecast slider 0/48, no ranking changes; stale form results marked; keyboard/mobile and attribution |
| Security/cost | No real keys in bundles/logs/errors, mock mode never calls external endpoints, known provider failure not fake success, no paid fallback, explicit live mode config and gate approval, response limits |

Numeric assertions: exact equality for categories, rankings and IDs. For geometry/summary sums, use absolute tolerance 1e-6 miles (or equivalent meters) on serialized numeric outputs; this is test assertion tolerance, not a ranking tolerance. For interpolated ETAs, endpoint exact to canonical seconds; interpolation assertion within 1 second. No tolerance at weather thresholds.

## 4. Browser and performance acceptance

Use deterministic fixture trip with three overlapping alternatives and mixed risks, including an ineligible route. Separate scenarios: all No Travel, all weather missing, fewer/zero routes, invalid form and partial grid. Assert actual route/checkpoint/zone feature counts and visible interactions. Select routes and checkpoints with mouse and keyboard-accessible equivalent (list or buttons). Test desktop 1280×800 and mobile 390×844; no horizontal overflow, controls usable, no obscured primary actions. Run automated accessibility checks with axe on main form/results; manually review map alternatives, labels, focus and contrast (target WCAG AA for text/UI controls). No critical/serious axe violations on tested surfaces.

For slider: instrument browser network and mock provider counters; from a settled map, change across all 49 hours without new analysis/weather calls, source reconstruction or trip reranking. Verify last selected hour and cell colors (not just label changes). Basemap tile requests due to unrelated navigation are excluded. Record performance with a 200-cell fixture in the agreed browser environment: target p95 <100 ms from slider input to feature-state update completion; record browser/device, methodology and measured value, and inspect visible responsiveness. This is a proposed measurable target, not a benchmark claim. Live FT-4 checks actual map/attribution and rendering on deployed or local live map; mock map tests alone do not close it.

## 5. Independent verification and evidence

Builder records command, exit status, test counts, relevant fixture/evidence path, and diff summary in PROGRESS.md. Owner or independent reviewer inspects changed paths, runs feature command and make verify, checks old tests were not weakened and verifies acceptance criteria. For failures, identify harness layer (instructions/tools/environment/state/feedback), explain fix and rerun. Missing runtime, browser, credentials for live gates, or failing tests are blockers, not passes. Owner records feature evidence and commit only after approval. F001/F002 have explicitly scoped bootstrap commands in feature list; all later features require full make verify.

## 6. Release gate

All features through F024 passing and FT-1…FT-5 passed by owner before live deployment F025. Verify hosted health, geocoding, three alternatives where available, ETA forecast matching, all risk summary invariants, recommendation explanation, slider 0–48, no secret exposure, free plan/attribution, and browser performance. Use a small owner-approved number of real requests within free budgets. If no-charge eligibility or live functionality cannot be verified, mark release blocked rather than presenting mock data as live. F026 completes README, known limitations, hosted and GitHub URLs and 5–10 min Loom walkthrough (target 5 minutes if free plan permits; verify actual plan). Owner approves public repository/deployment and recording; no automatic publishing.
