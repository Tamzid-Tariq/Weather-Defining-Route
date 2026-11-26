# Engineering rules

Status: proposed baseline; see `../DECISIONS.md` for approval and live gates.

## 1. Authority and boundaries

- R-SCOPE-01: Original assignment and $0 constraint cannot be relaxed by the agent. Human-approved `DECISIONS.md` resolves policy; `Risk_Engine.md` defines risk, `Architecture.md` defines boundaries, `API_Contract.md` defines the HTTP interface, `Testing_Standards.md` defines evidence. `feature_list.json` defines scope. `AGENTS.md`/`CLAUDE.md` route to these rules. If any file conflicts, is missing, or is ambiguous, report it and stop affected work; never choose an interpretation silently.
- R-SCOPE-02: WIP=1. Only the owner selects the feature and approves its plan before edits. Work only in the feature's allowed paths, including associated tests and necessary progress records; new paths require approval. No speculative refactor, extra features, or dependency substitutions.
- R-SCOPE-03: Protected: `AGENTS.md`, `CLAUDE.md`, `docs/`, `DECISIONS.md`, feature definitions/acceptance criteria/dependencies/verification/allowed paths in `feature_list.json`, verification scripts, CI, hooks, permissions and lockfiles. Changes require specific owner approval; F001–F003 may establish their approved baseline files. Only owner changes feature state to `active` or `passing` and records evidence. Agent may update `PROGRESS.md` and report a proposed blocked state; owner records it.
- R-SCOPE-04: Do not commit, push, merge, deploy, delete unrelated files, overwrite user changes, reset history, use force push, or access unrelated directories/accounts without explicit permission. Never weaken checks, alter expectations to fit a bug, bypass guardrails, fabricate evidence, or mark unexecuted checks passed.
- R-SCOPE-05: Do not run arbitrary installation scripts, use elevated privileges, or access real secrets directly. Owner configures tool permissions/hook enforcement where supported. Reading a rule is not an enforced sandbox. Allow scoped file edits and approved test commands; ask before network, installs, live calls, or changes to protected paths. Do not circumvent restrictions through another tool.

## 2. Session protocol

Start: read AGENTS.md, PROGRESS.md, DECISIONS.md, feature_list.json and Rules.md; inspect `git status --short` and relevant code. Read task-specific docs. Run `make verify` if established; for F001/F002 before it exists, run the documented available bootstrap checks and record missing targets. Report existing failures. Present feature ID, scope, files, acceptance cases, test commands, exclusions and blockers; wait for approval before editing. Never activate another feature on your own.

During: write failing tests for approved behavior where feasible, implement smallest coherent change, run targeted verification; inspect diff. Do not change previous tests except with specific owner approval for a documented correction.

End: run feature command and `make verify` once established; record exact commands, exit codes, limitations and diff summary in PROGRESS.md; report remaining blockers and next proposed feature. Owner or separate evaluator reruns checks, reviews diff, then records feature status/evidence and commits. Stop; do not start next feature. A failing baseline or unavailable mandatory check blocks completion.

## 3. Architecture and implementation

- Keep API → analysis → adapters/pure modules dependency direction; no business logic in DRF views. `risk/` and `geo/` have no I/O, Django imports or clock access. Weather alignment belongs to weather normalization/time alignment; risk receives normalized samples. Inject time into orchestration and validation. Use typed dataclasses and provider Protocols. No raw provider JSON leaks to API.
- Python: type annotations at public boundaries, clear names with unit suffixes, small functions, explicit exception types, no broad silent exception handling. TypeScript: strict mode, typed API client, no unapproved `any` or suppression; validate responses at boundary. React components render backend risk; never duplicate thresholds or recommendation rules.
- Canonical distance meters, duration seconds, UTC aware timestamps, WGS84 longitude-first GeoJSON; exact 1609.344 meters/mile. API exposes units as defined in the contract. Do not round before thresholds or ranking. No negative/NaN/infinite weather values, or zero-length routes. Preserve provider index. No invented geometry, weather, ETAs, or route alternatives. Mock mode is clearly labeled; never silently fall back from live to fake data.
- Error responses and warnings follow API contract; unknown is not low. No Travel is never recommended. Incomplete ETA data makes a route ineligible. Forecast slider data never changes trip ranking. Use centered zones for route display and a separate spatial grid for heatmap.
- Keep UI responsive, keyboard accessible, readable with non-color risk cues and provider attribution. Map layers reuse sources and features; slider updates local data only. No additional authentication, saved trips or non-goal features.

## 4. Dependencies, cost and provider access

- R-COST-01: $0 hard limit. No payment details, paid trials, subscriptions, automatic billing/overages, or paid fallback. Verify free-plan eligibility for hiring assessment and licensing before provider use. If unavailable, stop and report; mock mode is only a development/testing mode, not a substitute for live final deliverable.
- R-COST-02: Use only approved allowlist in DECISIONS.md OD-15. Pin compatible runtime and dependency versions; commit reviewed lockfiles. No new direct dependencies, Docker or provider without approval. CI uses locked installs.
- R-COST-03: Live provider gates and limits in DECISIONS.md are mandatory. No live calls in automated tests or CI. Use sanitized fixtures and explicit mocks. Cache only if terms permit; cache keys include all response-affecting parameters. Do not claim per-instance throttling enforces a global budget.
- R-COST-04: Respect deadline, checkpoint/cell caps, billable units, HTTP attempt count and retry rules in Architecture.md. Check quota before retrying. Do not retry 4xx, switch to paid endpoint, or omit required ETA points. Slider must not fetch analysis/weather data. Respect attribution and terms.

## 5. Security

- R-SEC-01: Keep `TOMTOM_API_KEY`, `DJANGO_SECRET_KEY`, `.env` and any real credentials out of Git, frontend, prompts, tests, fixtures, screenshots and logs. `.env.example` placeholders only. Owner injects secrets into runtime. CI uses synthetic values and scans built frontend/tracked changes.
- R-SEC-02: Only backend talks to routing/weather providers; fixed approved HTTPS hosts, no user-controlled provider URL. Validate input and output, explicit timeout and bounded payloads. Production DEBUG=False, host allowlist, same-origin API, no wildcard CORS; no persistent user data or raw trip logs. No auth/session dependency for public stateless endpoints; review CSRF posture for JSON-only unauthenticated POST and do not disable middleware globally.
- R-SEC-03: Redact URLs/query keys, Authorization headers, credentials, raw provider bodies, and stack traces from public errors and logs. Log safe codes, elapsed times and request IDs only. Do not expose underlying provider errors directly.

## 6. Verification and definition of done

Use commands in Testing_Standards.md and the exact active feature command. All relevant acceptance criteria, regression checks, review and evidence must pass; no skipped critical checks. F001/F002 are explicit bootstrap exceptions only until make verify exists; F003 establishes full gate. No tests may depend on external API credentials or internet weather/map services. Live feasibility and smoke checks are separate, owner-authorized. A passing feature does not imply production readiness; release also requires all gates and successful hosted smoke test. Owner approves status and commit; stop after current feature.
