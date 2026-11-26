# Project Progress

## Current Phase

Owner-approved FR-05, FR-06, FR-07, FR-11, FR-12 and FR-13 batch implemented for local review, with specifically approved FR-08-10 prerequisites and incremental weather assessment. The bounded local live app is running at http://127.0.0.1:5173 (Django 127.0.0.1:8000). Final `make verify` passed 412 tests. Release/hosting gates and owner feature-status review remain pending.

## Completed

- Existing foundation, Make targets, reproducible runtime, lint/test/build/credential checks and offline desktop/mobile browser harness retained.
- Origin/destination selection, departure/timezone, cargo pounds and 10/25/50-mile controls retained and integrated with the real local API.
- TomTom returns up to three distinct truck alternatives, using provider cumulative-time profiles or an explicitly labelled fallback. Full-path checkpoint sampling includes both endpoints; centered zones partition canonical distance.
- Open-Meteo normalization honors actual units, requires rain plus showers, aligns wind/precipitation to ETA without clamping, and preserves missing values. Bounded chunking, retry reservations, quota handling and deadlines fail closed.
- Canonical weather/load rules, six risk-distance buckets, partial averages, eligibility and exact lexicographic ranking implemented server-side. Unknown is never treated as Low; No Travel and incomplete ETA data are excluded from recommendations.
- The approved preview extension serves assessed results without pretending to implement the complete heatmap response. All route alternatives, ETA weather/risk, six distance buckets, recommendation explanation and provider attribution are visible in the UI.
- Lazy MapLibre map renders all routes, selected ETA-risk zones, dashed Unknown zones and labelled O/D endpoint markers. Route buttons and lines select alternatives; bounds refit when the viewport changes. Mock rendering uses only local resources.
- Owner-approved MapLibre 6.19.0 installation adds 25 locked package entries and changes zero pre-existing package versions. No other dependency was added.
- The private provider key and generated local Django signing key reside only in ignored backend/.env. Existing recursive ignore rules already cover it; Git does not track it. Test settings skip opening the private file. Server access logs omit trip paths/queries; unexpected diagnostics contain only exception type/function names.
- DECISIONS.md LD-01 records the explicit owner-approved local exception. Production/WSGI cannot use this exception; normal gates remain required. Live response caching remains disabled.

## Verification Status

Session baseline: `make verify` passed 280 tests before this batch (190 backend, 58 frontend, 14 harness, 18 browser). Final command from the repository root:

```powershell
C:/msys64/usr/bin/make.exe verify PYTHON=.venv/Scripts/python.exe
```

Exit 0: Ruff lint/format, ESLint, Prettier, application/E2E TypeScript checks, **313 backend + 65 frontend + 14 harness + 20 browser tests = 412**, Django checks, production build and credential/sentinel scan of 148 source/index and 6 built files. Existing tests and external-network guards were not weakened. Both browser viewports rendered three actual WebGL route features and two endpoint markers, selected Route B, displayed ETA weather/risk and had no horizontal page overflow or browser runtime errors. All regression tests use explicit synthetic providers with external traffic blocked.

Build: initial JS 80.22 kB gzip; lazy MapLibre chunk 294.22 kB gzip plus its local worker (550.75 kB uncompressed). Vite's large lazy-chunk warning remains visible. No hosted performance or full accessibility claim is made. A separate requested branch-coverage measurement could not run because pytest-cov is absent from the approved installed lock; no coverage percentage is claimed and no dependency was added for it.

Live evidence is separate from regression tests. Two bounded TomTom route probes each returned three distinct positive-metric routes with usable time profiles; Open-Meteo's two-location probe returned 50 UTC hourly slots/location with verified unit metadata. Two subsequent complete live browser smoke checks succeeded. The latest, 2026-11-26T08:26:22Z, assessed Chicago to Detroit, 35,000 lb, 50-mile spacing in **6,140 ms**: three routes, checkpoint counts 7/8/8, provider-profile ETAs, 100% known-risk coverage for each, no warnings and a duration-based recommendation. Browser requests used only loopback and tiles.openfreemap.org; no provider key or direct TomTom/Open-Meteo browser request. Three routes and two endpoint markers rendered, selection worked, attribution was visible, and desktop/mobile page overflow/runtime-error checks passed.

Ignored local evidence: backend/.cache/local-live-smoke.json, local-live-desktop.png and local-live-mobile.png. Regression screenshots: frontend/test-results/artifacts/weather-assessment-assesse-c53bf-ders-every-route-with-WebGL-{desktop,mobile}/assessment-map.png. These are local review artifacts, not committed provider-response fixtures.

## Limitations and remaining blockers

- One initial integrated live attempt returned a sanitized 500. Its original exception was not retained. After adding safe type/function diagnostics and restarting, two complete live checks succeeded; the original cause remains unconfirmed. This is an explicit local-review limitation, not a claim that every live request succeeds.
- Full FT-1 through FT-5 release evidence, operative TomTom terms/account usage review, production budgets/hosting and hosted CI remain pending. The owner-approved LD-01 loopback exception does not pass those gates or authorize deployment.
- The full route-analyses endpoint, separate spatial area heatmap and 0-48-hour slider remain deferred as explicitly approved. The current map's ETA-risk road zones are not a forecast area heatmap. Full mobile bottom-sheet and checkpoint-popup interaction remain later UI work; this batch uses an accessible responsive form/results flow.
- Per-instance throttles are best effort and do not replace the confirmed no-charge provider plans. Live caches remain off pending final terms review.
- Coverage reporting, production latency/bundle acceptance and comprehensive accessibility/release checks remain pending; no fabricated coverage or hosted result.

## Review and next steps

Owner reviews this batch at http://127.0.0.1:5173: select both live place results, departure, cargo pounds and interval, then Analyze routes. Review every alternative, map selection, checkpoint ETAs/weather, risk-distance summaries and recommendation explanation. The owner alone reconciles feature states/evidence. No protected feature status was changed, no next feature started, and no commit, push or deployment performed in this batch.

## Session History

### 2026-11-26 - FR-05-07 and FR-11-13 local live batch

Authorization: owner requested these six requirements, supplied a key for ignored backend/.env, approved MapLibre 6.19.0 and its lockfile change, approved FR-08-10 prerequisites and the incremental assessed-preview contract, confirmed no-charge/non-commercial eligibility and bounded probes, and explicitly approved enabling the loopback live app with 30-second / 50-location / 12-attempt / 1,000-reserved-unit limits. WIP remained within the sequential approved batch; no owner-only feature transitions were made.

Changed areas: backend/apps/{analysis,api,geo,geocoding,risk,routing,weather}, backend/config/{environment,local_live,logging,settings,urls}, associated backend unit/integration tests; frontend planner/client/domain, map and result components/tests, app layout, two offline E2E cases and the approved package manifests; shared synthetic contracts/route-preview.json and route-assessment.json; approved docs/API_Contract.md extension and DECISIONS.md LD-01, backend/README.md and this progress record. Earlier FR-04-07 changes remain uncommitted in this same workspace. No credentials were staged.

Verification corrections: exact decimal conversion fixed snowfall boundary roundoff discovered by tests; MapLibre 6 uses namespace imports and an explicit local worker asset, fixing real browser worker errors; the synthetic fixture is read through the client boundary parser. A new test's text locator was corrected to include the displayed No data symbol. Existing tests were not changed. Final full gate and bounded live evidence are recorded above. Final Git diff and new-file whitespace/encoding review completed; no temporary debugging code remains in application source. Safe sanitized diagnostics are intentional and covered by existing privacy assertions. Owner review is the next action.

### 2026-11-26 — F001 implementation and bootstrap verification

Authorization: the owner instructed the maintainer to work on the application and create the Makefile and supporting files after updating the reported inconsistencies. This session carried out the previously presented F001 foundation plan. No approval/status fields in protected decision or feature files were rewritten.

Session start: reread `Agents.md`, `PROGRESS.md`, `DECISIONS.md`, `feature_list.json`, engineering rules and F001-relevant architecture, API, testing, technology, functional/non-functional and UI specifications. Git had no commits and all existing specifications were untracked. Initial `make verify` could not execute because Make was absent from PATH.

Implementation:

- Root: `Makefile` (`help`, `setup`, `up`), `init.sh`, `.gitignore`, placeholder-only `.env.example`, `.python-version`, `.nvmrc`. Added `.gitattributes` to preserve LF for Makefile/POSIX entry point on Windows; this additional setup file is included in the review.
- Backend: stateless Django/DRF configuration, WSGI/manage entry points, `/api/v1/health`, pytest configuration, health tests, network-denial fixture, and a paired-server failure-cleanup regression test.
- `backend/dev.py`: exact runtime checks, hashed wheel-only Python install, locked `npm ci` with lifecycle scripts disabled, occupied-port preflight, foreground loopback servers, explicit mock mode, ephemeral development signing key, and cleanup of owned processes on interruption/failure.
- Frontend: strict TypeScript, Vite same-origin `/api` proxy, Tailwind integration, minimal accessible development-preview shell, Vitest/jsdom render test, and production build script. No planner, provider adapter, weather classification, recommendation or map feature was implemented.
- Setup instructions and exact bootstrap commands are in `backend/README.md`.

Runtime/dependency choices for owner review:

- Python 3.12.10, Node 26.13.1, npm 11.20.0; Django 5.2.19 and DRF 3.18.3; React/React DOM 19.3.1; TypeScript 7.0.2; Vite 8.3.8; Tailwind 4.3.5; Vitest 5.1.2. Full direct pins are in the manifests; transitive pins/integrity are in lockfiles.
- Python 3.12.10 is the last standard Windows 3.12 binary in the official installation feed. Newer 3.12 security releases are source-only; update/reverify the Python runtime before production release. This local bootstrap is not a production security approval.
- Matching official Windows Python and Node distributions were downloaded into ignored `backend/.tools/` and SHA-256 verified against official feed/checksums. The setup helper uses them locally; no machine-wide runtime or persistent PATH changes were made.
- Used existing MSYS2 GNU Make 4.4.1 by adding `C:\msys64\usr\bin` to the tool process's PATH only. No Make installation was needed.
- Python lock contains 12 exact packages with SHA-256 hashes. npm lockfile v3 contains 167 resolved entries (100 packages installed for this platform). npm lifecycle scripts were not run. No paid services, credentials or payment methods were used.

Verification evidence (commands from repository root with the pinned Node/npm and `.venv` on PATH):

| Command/check | Result |
|---|---|
| `make setup` | Exit 0; installs locked Python/npm dependencies. Repeated successfully without changing either lockfile. |
| `make setup && python -m pytest backend/tests/integration/test_health.py -q && npm --prefix frontend run test -- --run baseline.test` | Exact F001 sequence run in MSYS2 bash; exit 0; 2 backend health tests and 1 frontend test passed. |
| `python -m pytest backend/tests -q` | Exit 0; 3 tests passed, including sibling shutdown/nonzero exit when a server fails. |
| `python backend/manage.py check --settings=config.settings_test` | Exit 0; no issues, 0 silenced. |
| `npm --prefix frontend run build` | Exit 0; TypeScript and Vite build passed. Initial JS artifact 69.57 kB gzip; no browser-performance claim. |
| `make up` plus HTTP checks | Both servers started. App returned HTTP 200. Direct and Vite-proxied health URLs each returned HTTP 200 and exactly `{"status":"ok"}`. |
| Second `make up` while servers occupied their ports | Expected nonzero exit (Make 2, helper 1); clear port-in-use error; original servers left running. |
| Ctrl+C and subsequent bind checks | Launcher printed shutdown; terminal reported interruption exit 1. Both 8000 and 5173 were subsequently available to bind; no owned server remained listening. |
| `make verify` after making GNU Make available | Exit 2: no `verify` target yet. Expected F001 bootstrap limitation; F003 owns this gate. |
| Git/source review | Reviewed new source using `git diff --no-index` against `/dev/null`; whitespace checks produced no errors. Regular Git diff is empty because the repository has no tracked files yet. No files were staged or committed. |
| Ignore checks | Confirmed local runtimes, resolver report, virtual environment, node_modules and frontend build output are ignored. |

Final review-harness corrections: normalized this progress record from its original CRLF to LF for the explicit no-index whitespace check. The initial npm integrity inspection incorrectly expected separate hashes for six `inBundle` entries; confirmed those entries are shipped inside Tailwind's integrity-pinned parent archive and corrected the inspection to validate that parent. These were inspection issues; application tests and expectations were not changed.

Red/green evidence: before implementation, both health tests failed on HTTP 404 and the frontend suite failed because `App` did not exist. After implementing the endpoint and shell, the checks passed without weakening expectations.

No temporary debugging code remains in source. Requirements, risk thresholds, architecture policies, `DECISIONS.md`, `feature_list.json`, and `docs/` were not changed. No commit, push, deployment or live-service activation was performed. F001 implementation is ready for owner review; this session stops before F002.

### 2026-11-26 — F002 quality commands and credential checks

Authorization: the owner explicitly requested "Start doing F002". Work remained within F002 paths plus this required progress record. The owner's instruction authorized continuation from the delivered F001 foundation; protected approval/status records were left for the owner.

Session start: reread `Agents.md`, progress, decision register, feature scope, engineering rules, testing standards, architecture, technology and non-functional requirements. Git still has no commits and all project files are untracked. Saved nonignored baseline copies under ignored `backend/.cache/f002-before/` to review actual changes without staging files.

Baseline: the first `make setup` failed with Windows EPERM because a running workspace Vite process held a native module open. Stopped that workspace development session, restored locked dependencies with `make setup`, and reran the baseline successfully: 3 backend tests, 1 frontend test, Django checks and the production build. Development servers remain stopped; `make up` is available after dependency work.

Implementation:

- `Makefile` and `backend/dev.py`: added `lint`, `test`, `build`; each runs steps sequentially, stops on the first failure and returns nonzero through Make. All use pinned runtimes, `.venv`, explicit mock mode and test settings. Failed subprocesses report the exit code without echoing arguments.
- `backend/pyproject.toml`: Ruff lint/import/upgrade/bugbear rules and format baseline for backend and scripts; local runtime/cache directories excluded. Quality gates check formatting without applying changes and disable Ruff cache writes.
- `frontend/eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, npm scripts: TypeScript-aware recommended ESLint rules, Prettier check mode and explicit `tsc --noEmit`. Existing strict TypeScript options remain intact.
- `scripts/secret_scan.py`: checks build assets, nonignored source and Git index contents. Uses exact blob identities to avoid rereading unchanged index copies; checks staged-only and deleted-worktree/index contents. Rejects private environment/key filenames without reading their contents, private setting references in frontend files, supported credential patterns and the build's synthetic sentinel. Findings omit matched values. Ignored environment files are never opened. Missing/empty output, invalid roots, unreadable/oversized inputs and unsupported entries fail closed.
- `make build` substitutes a fresh synthetic value for the known private key names and their public-prefix variants, runs Django checks and the production frontend build, then scans output/source/index. No actual key is passed to the scanner.
- `backend/tests/unit/test_secret_scan.py`: 22 synthetic scan cases, including CRLF, exact placeholders, binary artifacts, missing data, source/index differences, redaction, client private-key references and CLI exit status. `test_quality_commands.py`: failure at each of the 10 command steps must stop execution, return nonzero and redact command arguments.
- `scripts/probe_quality_gates.py`: repeatable real-Make fault checks. Creates only uniquely named disposable probe files and removes each in `finally`; existing application/tests and Git index are untouched. Nine probes cover Ruff lint/format, ESLint, Prettier, type checking, backend/frontend tests, frontend build and credential scanning. The value-free result report is `backend/.cache/f002-failure-probes.json` (ignored).
- Updated `backend/README.md` with setup, current gates, scanner scope/limits and probe instructions. Applied the initial formatter baseline to `backend/dev.py`, health test whitespace and frontend App/CSS. No application feature or risk policy was changed.

Dependency review:

- Added Ruff 0.17.6 to the hashed Python lock, retaining all 12 prior package versions. Included hashes for all 17 published Ruff platform wheels; installs remain wheel-only.
- Added ESLint 10.15.0, Prettier 3.10.1 and the standard ESLint integration packages `@eslint/js` 10.0.1 and `typescript-eslint` 8.74.0.
- Changed TypeScript 7.0.2 to 6.0.3 because the selected adapter explicitly supports `>=4.8.4 <6.1.0`. This is a compiler compatibility pin within the existing approved stack; the rationale and primary package-metadata link are in `backend/README.md`.
- Compared complete old/new npm resolutions: TypeScript is the only changed version among existing packages; 92 new lock entries supply lint tooling. `npm ls --depth=0` exits 0 with compatible installed dependencies. npm lifecycle scripts remain disabled. No new application service or paid dependency was activated.

Verification already observed:

| Command/check | Result |
|---|---|
| Restored F001 baseline sequence | Exit 0 after releasing the development-server file lock; 3 backend and 1 frontend tests, Django check and build passed. |
| F002 `make setup` | Exit 0; Ruff installed from the hashed lock and npm installed the updated lock with lifecycle scripts disabled. |
| Targeted F002 tests | Exit 0; 32 tests passed (22 scanner cases and 10 failed-step propagation cases). |
| First `make lint && make test && make build` | Exit 0; Ruff/format, ESLint, Prettier, TypeScript, 35 backend tests, 1 frontend test, Django check, production build and secret scan passed. |
| `python scripts/probe_quality_gates.py --make C:/msys64/usr/bin/make.exe` | Exit 0; all 9 probes passed. Every intentionally faulty Make target returned 2, included the expected diagnostic and omitted the synthetic credential value. All disposable probe files were removed. |
| Existing test preservation | All three pre-existing Python test/support files retain identical parsed ASTs; the pre-existing frontend test retains the same TypeScript syntax tree. No test expectations or assertions were weakened. |
| Protected scope | All 18 protected/out-of-scope baseline files match their saved bytes, including all `docs/`, `Agents.md`, `DECISIONS.md`, feature definitions and root configuration outside F002. |

Corrections during verification: scanner tests exposed CRLF handling and parent-Git-root acceptance; fixed the scanner and retained the failing vectors. The first real formatter probe expected older Ruff wording; updated only that harness diagnostic marker to Ruff 0.17.6's actual "would be reformatted" output and reran all nine probes successfully. No check was disabled or expectation weakened to obtain a pass.

Final completion evidence:

- Reran the exact `make lint && make test && make build` sequence after probe cleanup and documentation updates: exit 0. Ruff checked and confirmed formatting for 18 Python files; ESLint, Prettier and TypeScript passed; all 35 backend and 1 frontend tests passed; Django reported 0 issues; Vite production build and credential scan passed.
- Final scanner covered 55 source/index files and 3 build artifacts. Build outputs retained the same JS/CSS asset identities as F001; no browser/UI behavior change is claimed beyond formatting.
- Captured hashes of every nonignored source file before the final gate and compared afterward: all 55 source files and both dependency lockfiles were unchanged by the quality commands.
- Compared F002 against saved F001 files: 12 existing files changed, 8 added, none removed. All changes are in F002's allowed paths or this progress record. New scripts/tests were reviewed; diffs for command wiring, pins, formatter-only changes and lock contents were inspected. Scope/diff inventory is in ignored `backend/.cache/f002-diff-review.json`.
- Confirmed no disposable probe files remain and the workspace Git index remains empty. No files were staged or committed; regular Git diff remains empty because the repository still has no tracked files, so review used saved baseline copies and `git diff --no-index`.
- Explicit `make verify` attempt returned 2: the target is not implemented yet. This is the documented F002 bootstrap exception; F003 owns the complete gate.

F002 is ready for owner review; no passing status was set by the agent. F003's `make verify`, E2E and CI remain unimplemented; provider feasibility gates remain pending. No architectural-policy change, commit, push, deployment, live provider request or paid service activation was performed. Stop before F003 until the owner approves continuation.

### 2026-11-26 — Private repository publication

Authorization: the owner explicitly requested "Make a private repository and push it there." This authorizes the initial commit and push of the existing project, including its specifications and F001/F002 implementation. It does not select or approve implementation of F003.

Destination: `https://github.com/Tamzid-Tariq/Weather-Defining-Route`. Created the repository in the owner's existing GitHub account and observed the **Private** badge before preparing the upload. GitHub CLI is unavailable; creation used the signed-in browser, and Git uses the existing credential manager without reading credentials. No paid service was activated.

Pre-upload verification: reran `make lint`, `make test` and `make build` using the installed GNU Make executable; all returned 0. Ruff/format, ESLint, Prettier and TypeScript passed; 35 backend tests and 1 frontend test passed; Django reported no issues; the production build and credential scan passed (55 source/index files and 3 build artifacts). Confirmed ignore rules exclude private environment files, virtual environments, dependencies, local runtimes/cache and generated build output.

Publication includes the existing specifications, source, tests, pinned lockfiles and this progress record. No application behavior, requirements, feature status or architectural policy was changed for publication. F002 remains ready for owner review. F003's full `make verify`, E2E and CI remain unimplemented, and live-provider feasibility gates remain pending.

Reviewed the initial staged inventory: 55 files. `git diff --cached --check` returned 2 solely for an existing extra blank line at the end of the protected `DECISIONS.md`; retained the owner's document unchanged. This whitespace finding does not affect the passing application checks.

### 2026-11-26 — F003 E2E, CI and complete verification

Authorization: the owner requested "Go ahead and start F003" after F002 delivery. Presented the F003 implementation scope and requested the specific lockfile approval required by F003's acceptance criteria. The owner approved adding `@playwright/test` 1.65.1, its `playwright`/`playwright-core` 1.65.1 dependencies, the manifest/lockfile update, and explicit Chromium provisioning. This is the only added direct dependency. Existing package versions are unchanged. Protected specifications, feature status and architectural decisions remain owner-controlled.

Session start: reread `Agents.md`, progress, decision register, feature scope, rules, testing standards, architecture, technical/non-functional requirements and relevant source. Git was clean on `main` at `2d3c688`. Baseline `make lint`, `make test`, `make build` returned 0: 35 backend and 1 frontend tests, Django checks, build and credential scan passed. The initial `make verify` attempt returned 2 because the target did not yet exist. Saved tracked-file hashes under ignored `backend/.cache/f003-before.json` for scope verification.

Implementation:

- `Makefile` and `scripts/verify.py`: `make setup` provisions locked packages then the pinned Chromium headless shell; `setup-browsers` is an explicit provisioning command. `make verify` sequences lint, tests, build and E2E in one process, including with parallel Make. `make test` includes separate harness tests. Standalone `make e2e` builds fresh production assets before checking E2E types and launching Playwright; the full gate builds once. Test commands never invoke dependency/browser installation.
- `frontend/package.json` and lockfile: exactly three new resolution entries, all Playwright 1.65.1; no existing version changed. npm lifecycle scripts remain disabled. E2E has a separate strict TypeScript project under `frontend/e2e/`; existing application type checks remain.
- `frontend/playwright.config.ts`: isolated Django test configuration and production Vite preview, exact loopback origins, no existing-server reuse, desktop 1280 x 800 and mobile 390 x 844 Chromium, one worker, no retries, forbidden focused tests, bounded timeouts and local reports/failure traces. Playwright owns server process-tree teardown.
- `frontend/e2e/`: smoke checks for the current visible preview, horizontal overflow, browser runtime errors, actual same-origin health response and local map-style fixture. Browser contexts block service workers, external HTTP requests and WebSockets; unexpected attempts fail tests. A separate negative test proves fetch/WebSocket interception against reserved `.invalid` names. No real provider endpoint or live map is used.
- `contracts/map-style.json`: synthetic empty MapLibre style, background only and no sources/remote resources. Loading/contents are tested; no actual map-rendering acceptance is claimed.
- `scripts/tests/`: 14 tests for fail-fast behavior at every full-gate stage, standalone fresh builds, E2E substep propagation, missing build/CLI, explicit browser provisioning and synthetic environment isolation. Reuses the existing backend network-denial fixture; existing tests were not changed.
- `scripts/probe_verification.py`: optional real-Make negative probe, using one uniquely named disposable browser test. Catches an intercepted external fetch so the browser guard itself must fail the complete gate in both projects; checks nonzero exit and server teardown, removes only its own probe file, and writes a value-free ignored report.
- `.github/workflows/ci.yml`: SHA-pinned official checkout/Python/Node actions, pinned runtimes, locked `make setup` then `make verify`, read-only repository permissions, no persisted checkout credentials, cache/artifact uploads or deployment. Manual dispatch only with explicit `zero_cost_confirmed` input before runner allocation. This operational default preserves the $0 constraint while account billing controls remain unverified; it is not an automatic PR status check or hosted pass.
- `scripts/README.md`: commands, setup/runtime requirements, test boundaries, local evidence, negative probe and hosted-run cost controls. Make help points to this current verification guide.

Verification and corrections so far:

- Red: new harness tests initially failed collection because `scripts.verify` did not exist. Green: after implementation, all 14 passed.
- The first locked setup hit Windows EPERM on a native npm module held by the workspace Vite development session. Verified its repository process path, stopped that Vite process, and its paired Django processes exited as well. A process-inspection race observed an already-exited Django PID; no unrelated process was stopped. Retried `make setup`: exit 0, locked packages restored and Chromium shell revision 1255 (Chrome 159.0.8154.6), FFmpeg 1013 and Winldd 1007 provisioned by Playwright. No elevation or global runtime/PATH changes.
- npm lock review used Python JSON parsing after Windows PowerShell's older JSON parser rejected the lockfile's empty root key. Confirmed exactly three additions, all 1.65.1, and no changed existing package version. Existing Python lock remains unchanged.
- `make lint`: exit 0; Ruff/format, ESLint, Prettier and both TypeScript projects passed. Separate Prettier syntax/format checks passed for workflow YAML and the shared JSON fixture.
- `make e2e`: exit 0; fresh production build/credential scan and all 8 browser tests passed. Confirmed ports 8000/4173 were available after completion. Inspected the saved desktop/mobile PNGs: preview text and card visible, no horizontal overflow or clipping. This closes the earlier preview-only visual-check limitation; no later-feature map/accessibility/performance claim is made.

Final evidence:

| Command/check | Observed result |
|---|---|
| `make setup` after releasing the development lock | Exit 0; hashed Python lock, locked npm install with lifecycle scripts disabled, and explicitly provisioned pinned Chromium shell and support binaries. |
| `make lint` | Exit 0; Ruff/format, ESLint, Prettier, application and E2E TypeScript projects. |
| `make e2e` | Exit 0; fresh production build, scan, E2E types and 8 desktop/mobile browser tests; server ports available afterward. |
| `python scripts/probe_verification.py --make C:/msys64/usr/bin/make.exe` | Probe exit 0; actual faulty `make verify` exit 2 after reaching all four stages. Guard diagnostic observed, both projects failed, both server ports available and unique probe removed. Value-free evidence: ignored `backend/.cache/f003-failure-probe.json`. |
| Final clean `make verify` | Exit 0 after probe removal; 23 Python files passed lint/format, frontend lint/format and both type projects passed, 35 backend + 1 frontend + 14 harness tests passed, Django had 0 issues, production build/credential scan passed, all 8 browser tests passed in 13.8 seconds. |
| Credential scan during final build | Passed: 76 source/index copies and 3 production artifacts. No real secrets or provider calls were required. |
| Workflow/fixture static check | Prettier YAML/JSON parse and formatting check exit 0. Official action SHA references were resolved from each repository's v6 tag. This is static review, not hosted execution evidence. |
| Visual preview review | Inspected ignored desktop/mobile `preview.png` artifacts produced by the browser tests; content readable, preview labels visible and no clipping/overflow. |
| Scope and existing-test preservation | Compared all 55 original tracked-file hashes: only Makefile, frontend package/lock and PROGRESS changed; other 51 files retain identical bytes, including all existing tests, backend code, specifications, runtime/Python pins and feature status records. Added 12 files in F003 allowed paths; no deletions. Scope inventory: ignored `backend/.cache/f003-scope-review.json`. |
| Git/diff hygiene | `git diff --check` exit 0; no staged changes, commit or push. No disposable probe remains. Existing source/tests were not weakened or auto-fixed. |

F003's local implementation is ready for owner review. Hosted CI remains unexecuted: source preparation does not verify the Ubuntu runner image, account allowance or zero-overage controls. The manual workflow must be reviewed and the no-charge conditions verified before an authorized dispatch. No architectural-policy/specification change, hosted CI run, commit, push, deployment, live provider request or paid service activation was performed in this F003 session. Stop before F004 pending owner review.

### 2026-11-26 — Owner-prioritized departure and cargo UI (FR-02/FR-03)

Authorization: the owner reported the missing visible controls. Explained that F003 was infrastructure and the form was originally scheduled for F015 after F014. Proposed bringing forward the departure date/time picker, visible timezone, cargo weight in pounds, validation and tests; the owner explicitly chose "Prioritize these UI controls now". This is a limited UI-order exception, not completion of F004, F014 or the full F015 planner. No requirements, dependency definitions, risk rules, feature-status metadata or architectural policies were rewritten.

Session start: reread Agents/progress/decisions, F004/F015 scope, engineering rules, functional/UI/API specifications, relevant architecture/non-functional/testing standards and existing components/tests. Preserved all pending F003 changes. The first `make verify` passed through lint/tests/build/scan but returned 2 at E2E because the workspace development server already occupied port 8000. Verified and stopped only the workspace Vite process; its paired server stopped too. The repeated full baseline returned 0 with all 58 existing tests. Saved 67 nonignored source hashes under ignored `backend/.cache/trip-controls-before.json` before edits.

Implementation:

- `frontend/src/App.tsx`: replaced the placeholder card contents with the editable trip-details form. Reduced vertical padding to keep the fields easier to reach; existing header, main heading, preview disclosure and no-live-provider notice remain.
- `frontend/src/app/TripPlanner.tsx`: one application-level form reducer owns entered values, touched fields and the freshly checked clock instant. Date changes clear a previous ambiguity choice; field changes/blur and validation use an injected clock. No requests, persistence or fabricated route results.
- `frontend/src/features/planner/TripDetailsForm.tsx`: labelled native `datetime-local` control, next-full-hour default, browser IANA timezone and explicit UTC offset, conditional offset selector for repeated local times, cargo input with numeric keyboard and lb suffix, formatting on blur and unformatted digits on focus. Inline errors are linked through `aria-describedby` and `aria-invalid`; touch targets are at least 48px high. Analyze stays visibly unavailable while route analysis is absent.
- `frontend/src/features/planner/tripDetails.ts`: pure Gregorian date parsing, Intl-based timezone round trips, gap rejection and explicit fold selection, absolute-time now-through-48h validation, and integer cargo range 0-100000 lb. Supports fractional offsets and half-hour daylight-saving changes. Cargo parsing rejects malformed grouping, fractions, exponent notation, negatives and nonfinite values; valid blurred values show thousands separators. No new dependency or lockfile change.
- `frontend/src/features/planner/plannerValues.test.ts` and `planner.test.tsx`: 43 new cases for valid/invalid pounds, boundaries, clock refresh, default hours/day rollover, explicit/fractional timezone offsets, non-existent/repeated local times and half-hour transitions, editable controls, error associations, corrections, formatting and no data submission.
- `frontend/e2e/trip-details.spec.ts`: 4 new scenarios in both existing viewport projects (8 cases): actual native input editing, timezone/offset display, zero API calls, formatting, no horizontal overflow, inline validation/correction, repeated-hour selection and gap rejection. Uses fixed clocks and explicit browser timezones. Existing tests and verification configuration remain unchanged.

Verification and corrections so far:

- Red: new targeted suites failed because their implementation modules did not exist. Green: after implementation, all 43 unit/component cases passed. Application/E2E TypeScript checks passed.
- First browser run: 12 passed, 4 new daylight-saving cases failed to observe a blur error. Inspected the browser error context: the ambiguity selector and entered values were correct, but a single Tab stayed inside native datetime input segments. Updated only the new harness interactions to focus the cargo field, causing the actual required blur. Retained all validation assertions; no application behavior or old test was weakened. Rerun of the new browser file passed all 8 cases in 14.9 seconds.
- Inspected desktop/mobile `trip-details.png` artifacts: both editable fields, timezone/offset, pounds suffix and preview limitation are readable, with no horizontal overflow or clipped date picker. `make lint` and final full regression results follow below.

No provider activation, paid service, dependency install, commit or push was performed for this UI change. Development will be restarted only after isolated verification finishes so the owner can inspect the updated local app.

Final completion evidence:

| Check | Observed result |
|---|---|
| Targeted `npm --prefix frontend run test -- --run planner` | Exit 0; 43 new unit/component cases passed. |
| Targeted `npm --prefix frontend run e2e -- trip-details.spec.ts` after correcting native blur interaction | Exit 0; 8 new desktop/mobile cases passed in 14.9 seconds. |
| `make lint` | Exit 0; Python/TypeScript lint, format and both type projects passed. |
| Final `make verify` | Exit 0; 35 backend + 44 frontend + 14 harness + 16 browser tests passed (109 total), Django had 0 issues, production build and credential scan passed. Browser suite took 27.7 seconds, with no failed, skipped or flaky cases. |
| Final build scanner | Passed: 83 source/index copies and 3 generated artifacts. No actual keys were needed. |
| Existing-source/test preservation | Compared 67 before-edit source hashes: only App.tsx and PROGRESS changed; all other 65 files remain byte-identical, including existing tests, all pending F003 implementation, both lockfiles, backend source, specifications and feature records. Exactly 6 new source/test files are listed above; no deletion. Inventory in ignored `backend/.cache/trip-controls-scope-review.json`. |
| Diff/cleanup | `git diff --check` exit 0. No temporary debugging or fault probes remain. Verified test ports 8000/4173 were released before restarting development. |
| Local app restart | `make up` started Django and Vite in explicit mock mode. App and updated form module returned HTTP 200; served module contains both new field labels; proxied `/api/v1/health` returned exactly the expected healthy status. App remains running at `http://127.0.0.1:5173` for review. |

This completes only the approved FR-02/FR-03 UI subset. Backend validation and the remainder of the trip planner/route analysis still require implementation and owner selection. No complete-app, live-provider, hosted-CI or feature-passing claim is made. Changes are local and uncommitted. Stop for owner review before expanding the feature scope.


### 2026-11-26 ? Owner-approved FR-04?07 batch and planner prerequisites

Authorization: owner requested the next four FRs together and discrepancy questions. The announced scope was FR-04 through FR-07. In response to documented dependency/live-gate conflicts, owner selected ?Include provider feasibility and origin/destination prerequisites in this batch? and ?Approve the separate route preview endpoint and UI?. Owner then said ?I will configure a Freemium key privately?. This authorizes implementation and feasibility preparation; it does not record live gate passage, account verification, commits or publishing.

Session start: read Agents.md, progress/decisions/feature plan and relevant architecture, rules, functional/nonfunctional, technology, API, UI, risk geometry and testing documents. Git was clean at f33442f on main, matching origin/main. Stopped only the identified workspace Vite process so the paired dev servers released the E2E ports. Full baseline make verify returned 0 with 109 tests. No earlier tests or verification scripts were modified.

Implementation and review paths:

- FR-04/F004: backend/apps/api/trip.py validates exact JSON integer types, origin/destination objects and distinct finite coordinates, labels, unknown fields, timezone-explicit departure and the injected 48-hour window. Defaults interval to 25; accepts only 10/25/50. Frontend adds accessible full-size radio segments with default 25 and the specified helper text. Existing date/time, DST ambiguity and pounds behavior remains covered by unchanged tests.
- FR-06/F007: backend/apps/geo/geometry.py indexes full haversine geometry, removes adjacent duplicate vertices, always reconciles to provider distance, warns above 1%, interpolates great-circle segments including longitude wrapping, samples exact intervals and one destination, clips centered zones and rejects degenerate/nonfinite geometry. The preview orchestrator preflights the combined 1,000-checkpoint cap before sampling. Units and Earth-radius approximation are documented in backend/README.md.
- FR-07/F008: backend/apps/geo/eta.py validates cumulative distance/time progress, interpolates nonuniform travel times, normalizes aware departure to UTC and preserves exact provider-duration arrival. Missing/invalid progress explicitly falls back with ETA_APPROXIMATED. Tests include UTC rollover, DST, decreasing/duplicate offsets, invalid values and oversized integers.
- FR-05/F011: backend/apps/routing/tomtom.py defines typed immutable route/profile boundaries, primary plus up to two alternatives, geometry deduplication without index renumbering, strict provider normalization, duration handling and exact cache identity. No cargo-to-gross-weight substitution or backend response caching. The stdlib HTTP transport uses a fixed HTTPS host, no redirects/retries, bounded body/socket timeout and sanitized timeout/quota/error classes; Retry-After is propagated when available as integer seconds.
- Origin/destination prerequisite/F010 and partial F015: backend/apps/geocoding/tomtom.py normalizes search results; /api/v1/places validates query/limit and labels mode via X-Provider-Mode. Frontend LocationSearch provides 300 ms debounce, minimum 3 characters, cancellation and stale-response rejection, session cache, keyboard combobox/listbox selection, errors and swapping. Free text alone cannot enable preview.
- Approved incremental interface: backend/apps/analysis/{providers,preview}.py, backend/apps/api/preview.py and backend/config/urls.py implement POST /api/v1/route-previews, explicit provider mode, fail-closed live gates, safe errors/request IDs, JSON-only input and best-effort search/preview throttles. The response contains geometry, checkpoints, zones and ETAs, with no weather, risk, ranking or recommendation. docs/API_Contract.md ?5 records the owner-approved addition while preserving the full analysis contract.
- UI: frontend/src/api/preview.ts validates response boundaries; TripPlanner keeps form/request/result state in its reducer and sends only explicit preview requests. RoutePreviewResults shows A/B/C alternatives, arrival and checkpoint tables with timezone/offset, approximation disclosures, mock/live source and ?No weather assessment?. Edits retain prior results marked out of date; quota failures preserve them and offer explicit retry. App/default-mode text remains honest about mock operation.
- Mock examples: only Chicago/Detroit selected-coordinate pairs, in either direction, have three fictional hand-authored paths. Other pairs return no routes. contracts/route-preview.json is a shared synthetic backend/frontend fixture. No provider content is fabricated as live data or silently substituted after failure.
- Feasibility: backend/apps/routing/probe.py is a separate owner-run maximum-three-call probe (two representative truck routes, one search), with required Freemium and terms confirmations plus private environment key. It prints only aggregate metadata, never URLs, raw payloads or keys; automated tests cover its fail-closed guards. backend/README.md documents commands, setup boundaries, cost limits and pending evidence. make up and all verification commands still force mock mode.

Verification and corrections:

- Targeted initial checks passed: trip validation 46, geometry 20, ETA 26, routing 16, geocoding/preview 20 after separating rate-limit state between independent invalid-request assertions. Later additions cover strict labels/offset overflow, transport safety, shared fixture equality, sanitized unexpected failures, gate guards and quota Retry-After.
- A forward class annotation initially failed geometry collection; added postponed annotations and reran successfully. Ruff/Prettier findings on new files were corrected. No old test expectations were changed.
- First expanded browser run: 16 original cases passed, 2 new cases failed because the visually hidden radio had a one-pixel click target. Fixed the implementation so the radio covers the entire visible segment. The next full run passed lint, backend/frontend/harness tests, build and credential scan; both new browser cases reached the real local backend but hit exact IEEE floating conversion comparison (149.99999999999997 vs 150). Updated only the new distance assertion to the approved absolute 1e-6-mile geometry tolerance in Testing_Standards.md; endpoint/time/spacing assertions remain.
- New frontend tests also verify the shared response fixture, malformed payload rejection, selected coordinates and interval submission, keyboard search, 299/300 ms debounce boundary, aborted/out-of-order search responses, linked field errors, alternative selection, stale edits without requests and preservation of results after quota failure. Prior tests remain unchanged.
- Final full regression: `C:/msys64/usr/bin/make.exe verify` returned 0 with 280 passing tests (190 backend in 6.79s; 58 frontend in 6.39s; 14 harness in 0.76s; 18 desktop/mobile browser cases in 31.0s), Ruff check/format, ESLint, Prettier, application/E2E TypeScript checks, Django system checks, build and credential/sentinel scan (114 source/index files and 3 build files). Production application JS was 76.34 kB gzip; no general performance or map-rendering claim follows from that size.
- Inspected desktop/mobile route-preview PNGs and initial-layout captures under ignored `frontend/test-results/artifacts/`. Fields, source/no-weather disclosure, alternatives, stale-state notice and checkpoint table are readable without horizontal overflow. The table intentionally scrolls internally. Corrected the expanded desktop card's alignment so the initial title stays at the top; repeated full verification passed. No map functionality or full WCAG/axe audit is claimed.
- Final shared-fixture comparison permits only 1e-9 numeric roundoff across platform math libraries while preserving exact keys, array lengths, IDs, timestamps and other values. This is below the approved geometry tolerance. After this new-test-only adjustment, `python -m pytest backend/tests/integration/test_preview.py -q` returned 0 (14 passed), `make lint` returned 0 and `git diff --check` returned 0. No previous test was edited.
- Restarted `make up` in mock mode for owner review; startup reports the app at 127.0.0.1:5173 and health at 127.0.0.1:8000/api/v1/health. Select Chicago and Detroit, enter pounds, choose an interval and press Preview routes & ETAs. Live FR-05 remains pending the explicit provider gates and actual live evidence.

Provider evidence, checked 2026-11-26 (public documentation only):

- https://docs.tomtom.com/platform/documentation/my-tomtom/plans-balance-and-top-ups states Freemium requires no card and blocks after the API allowance; pay-as-you-grow/prepaid/top-ups are separate. Actual account state is not verified.
- https://docs.tomtom.com/pricing and https://docs.tomtom.com/platform/documentation/status-and-support/faqs provide current allowances and 429 behavior. No legacy daily-quota assumption was coded. Owner must confirm eligible account/no-charge settings and inspect actual probe usage.
- https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route documents maxAlternatives=2 plus primary, truck travel mode, future departure, full polyline and cumulative progress through repeated extendedRouteRepresentation=distance/travelTime parameters. https://docs.tomtom.com/search-api/documentation/search-service/fuzzy-search documents the normalized search fields.
- https://docs.tomtom.com/legal/terms-and-conditions did not expose operative terms to the text browser. Current third-party-map rights, permitted caching/retention and attribution still require completed review. No FT-5 pass is claimed from pricing/FAQ alone. Backend caching is disabled; all retained route examples are synthetic.
- No key is present in the inherited server environment at the latest check. No live probe or paid service was invoked. FT-1 and FT-5 remain pending, as do FT-2/FT-3/FT-4 and full-analysis live budgets. The owner alone records approvals in DECISIONS.md and enables live mode.

Handoff: no dependency/lockfile, feature status, DECISIONS.md, CI, verification harness, prior tests, commit or remote history changes. Work remains local for one batch review; no next FR work has begun.
