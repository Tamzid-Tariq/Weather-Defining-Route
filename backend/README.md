# Local development and verification

F001 supplies the React shell, Django process-readiness endpoint and reproducible
setup/start commands. F002 supplies lint, test, build and credential-scan gates.
Trip analysis and provider adapters are not implemented yet. Development uses
mock mode and makes no provider calls.

## Prerequisites

- Python **3.12.10** (`.python-version`). This is the last standard Windows 3.12
  binary in the [official Python installation feed](https://www.python.org/ftp/python/index-windows.json). Newer 3.12 security releases
  are source-only; update the runtime and reverify before a production release.
- Node **26.13.1**, with npm **11.20.0** (`.nvmrc` and `frontend/package.json`).
- GNU Make and a terminal. A POSIX shell can also run `sh init.sh` for setup.

`.gitattributes` preserves LF line endings for the Makefile and POSIX entry point,
including on Windows checkouts.

Select the pinned Python and Node versions with your runtime manager before
setup. The helper can also use matching Windows distributions in the ignored
`backend/.tools/python-3.12.10/` and
`backend/.tools/node-v26.13.1-win-x64/` directories. It never downloads runtimes,
changes system PATH, runs installers, or replaces an existing virtual environment.

In PowerShell on this workstation, Make is installed in MSYS2. Add it to the
current terminal only, then run the same Makefile commands:

```powershell
$env:Path = 'C:\msys64\usr\bin;' + $env:Path
make setup
make up
```

On a POSIX shell with the pinned runtimes selected:

```sh
make setup
make up
```

If your Python executable is named `python3`, use `make setup PYTHON=python3`
and `make up PYTHON=python3` (or `PYTHON=python3 sh init.sh`).

Setup creates `.venv`, installs the complete SHA-256-locked Python dependency
set, and runs `npm ci` using the checked-in npm lockfile. Python installation is
wheel-only; npm lifecycle scripts are disabled. Setup needs network access to
the package registries. Running the app and baseline tests needs no credentials
or external services. Lockfile/version updates require owner review.

Stop `make up` with Ctrl+C before refreshing dependencies. On Windows, a running
Vite server holds native modules open and `npm ci` cannot replace those files.

`make up` runs both servers in the foreground:

- App: <http://127.0.0.1:5173>
- Health: <http://127.0.0.1:8000/api/v1/health>, returning `{"status":"ok"}`
- Same-origin proxy: <http://127.0.0.1:5173/api/v1/health>

Ctrl+C stops both servers. If either server fails, the launcher stops its sibling
and exits nonzero. Occupied ports fail before startup; no unrelated process is
stopped. Servers bind to loopback only. Django reload is disabled to keep a single
owned process; restart `make up` after backend edits. Vite reload remains enabled.

The launcher generates an ephemeral development signing key if the environment
does not supply one. It never saves or displays that key. Django defaults to
DEBUG off outside the launcher. `.env.example` is documentation with placeholders;
it is never loaded or copied automatically. An actual signing key must be
provided through the environment for deployment. No database/migrations required.

## F001 verification

Activate `.venv` and ensure the pinned Node/npm are on PATH:

```sh
make setup
python -m pytest backend/tests/integration/test_health.py -q
npm --prefix frontend run test -- --run baseline.test
python backend/manage.py check --settings=config.settings_test
npm --prefix frontend run build
```

On PowerShell, activate with `. .venv/Scripts/Activate.ps1`. On POSIX shells, use
`. .venv/bin/activate` (Git Bash with Windows Python uses `.venv/Scripts/activate`).

Manually check `make up`, the app URL, both health URLs, and Ctrl+C cleanup.

## F002 verification

From the repository root, after `make setup`:

```sh
make lint && make test && make build
```

The Make commands select the pinned local runtimes and `.venv`; manual activation
is not required for these targets. In PowerShell you can run each command on its
own line, or use the MSYS2 bash shell for the exact `&&` sequence above.

- `make lint` checks Python with Ruff lint/format, then runs frontend ESLint,
  Prettier and TypeScript type checking. It never applies fixes or emits code.
- `make test` runs all backend tests and frontend Vitest in non-watch mode.
- `make build` runs Django checks in test configuration, the production frontend
  build and the source/index/artifact credential scan. A failed step stops its
  target immediately and causes Make to exit nonzero.

F002 pins Ruff 0.17.6, ESLint 10.15.0, `@eslint/js` 10.0.1, Prettier 3.10.1 and
`typescript-eslint` 8.74.0. TypeScript is pinned to 6.0.3: the selected adapter's
[declared peer range](https://registry.npmjs.org/typescript-eslint/8.74.0) is
`>=4.8.4 <6.1.0`, so F001's TypeScript 7 pin could not be used with this lint
baseline. Other existing dependency versions are retained. Python platform
wheels and npm package integrity are locked; installation scripts remain disabled.

The lint configuration follows the standard
[Ruff configuration](https://docs.astral.sh/ruff/configuration/) and
[TypeScript ESLint flat-config setup](https://typescript-eslint.io/getting-started/).
Formatting follows the configured
[Prettier check mode](https://prettier.io/docs/cli#--check); generated build output
is excluded from formatting and included in the credential scan.

### Credential scan

Build injects a fresh synthetic value into the known private setting names and
their `VITE_` variants, then checks that value did not enter the output. This
check uses synthetic values; never pass an actual key as a scanner argument. Failing
commands report their exit status without echoing command arguments.

`scripts/secret_scan.py` scans every generated asset, nonignored source files and
the Git index, including staged-only contents. An unchanged worktree/index blob
is checked once. Before the first commit, untracked nonignored source files are
included. Ignored `.env` files are never opened; a tracked environment/private-key
file is rejected by filename. Findings contain only path, line, rule and origin.

The scan rejects known credential patterns and private setting references in the
frontend. It fails if inputs cannot be verified, the build is missing/empty, a
path escapes the repository, an unsupported symlink/index entry is encountered,
or a file exceeds 10 MiB. Two exact source placeholders are permitted: the root
`.env.example` signing-key placeholder and the synthetic test-settings signing
value. Those exceptions do not apply to build output. This targeted scan cannot
identify every possible credential format or remove secrets from Git history.

### Failure probes

For a separate, repeatable check that the actual Make gates fail correctly:

```sh
python scripts/probe_quality_gates.py
```

Activate `.venv` first. On this workstation, an explicit Make path is available:

```powershell
.venv/Scripts/python.exe scripts/probe_quality_gates.py --make C:/msys64/usr/bin/make.exe
```

The probe runner creates uniquely named disposable faults, one at a time, in the
source/test directories. It checks actual Make failures for Ruff lint/format,
ESLint, Prettier, TypeScript, backend/frontend tests, frontend build and the
credential scan. It removes each probe in `finally`, does not change existing
files or the Git index, and writes a value-free report to ignored
`backend/.cache/f002-failure-probes.json`. Run it separately from other checks,
then run the clean F002 sequence again.

F003 established E2E and the complete local `make verify` gate. Hosted CI remains
separately unverified and requires owner-confirmed no-charge runner eligibility.

### Route-only preview (FR-04–07)

Run `make up`, select Chicago as origin and Detroit as destination (or swap them),
enter whole cargo pounds, and choose 10, 25 or 50 miles. **Preview routes & ETAs**
calls the real local Django `POST /api/v1/route-previews` endpoint. Mock mode has
only these two sample places and three explicitly fictional routes. It never
invents routes for other pairs or substitutes samples after live-provider failure.
All results are labelled **No weather assessment**: no route is recommended.
Analyze routes adds ETA-aligned weather, risk distances and backend recommendation.
Mock weather is fictional; no external service is contacted by make up.
The response contract is in `docs/API_Contract.md` §5; the shared synthetic example
is `contracts/route-preview.json`. Search uses `/api/v1/places` and requires a
selected result, not free text. Edits mark an existing preview out of date.

Geometry uses the full path with a spherical haversine approximation (mean Earth
radius 6,371,008.8 m), then scales cumulative positions to provider distance.
Interpolation and clipping follow great-circle segments, including longitude
wrapping. One mile is exactly 1609.344 m. A difference exceeding 1% is disclosed.
The combined route checkpoint count is capped at 1,000 before sampling. ETAs use
valid cumulative provider times; otherwise the distance-proportional fallback is
explicitly labelled. ETAs assume continuous driving, without rest stops. Entered
cargo never supplies gross vehicle weight or guarantees legal payload/clearance.

### TomTom feasibility and live setup

No live gate is passed by offline tests. Official pages reviewed 2026-11-26:

- [Plans and balance](https://docs.tomtom.com/platform/documentation/my-tomtom/plans-balance-and-top-ups): Freemium needs no card and blocks requests after its allowance. Confirm the actual account is Freemium, without purchased credits or top-ups.
- [Pricing](https://docs.tomtom.com/pricing) and [FAQs](https://docs.tomtom.com/platform/documentation/status-and-support/faqs): confirm the account's actual allowance/eligibility; do not rely on old daily-quota figures.
- [Calculate Route v1](https://docs.tomtom.com/routing-api/documentation/tomtom-maps/v1/calculate-route): truck mode, `maxAlternatives=2`, future UTC departure, full polyline, repeated `extendedRouteRepresentation=distance` and `travelTime` options. Actual three-route availability and cumulative profiles require live evidence.
- [Fuzzy Search](https://docs.tomtom.com/search-api/documentation/search-service/fuzzy-search) and [terms](https://docs.tomtom.com/legal/terms-and-conditions): owner must finish the applicable terms review, third-party-map rights, retention/caching and attribution review. The terms page did not expose its operative text to the text browser; this is unresolved, not approval.

After the owner reviews terms, confirms the no-charge account, configures
`TOMTOM_API_KEY` privately in the same terminal's server environment, and authorizes
the bounded probe, run from the repository root in PowerShell:

```powershell
Push-Location backend
../.venv/Scripts/python.exe -m apps.routing.probe --confirm-freemium --confirm-terms-reviewed
Pop-Location
```

This is a separate, explicit live command: two long-haul truck-route requests and
one search maximum, no retries. It prints counts/profile-validity only, never keys,
URLs, geometry or raw provider bodies. It does not retain provider responses or
record a gate as passed. Owner review must also inspect actual account usage and
key-redacted responses under the account's permitted retention terms. Do not paste
keys into chat, source files, screenshots or Git. Missing confirmations or key exit
with code 2. Automated verification only tests these guards using fake providers.

The application defaults to mock. Only after the owner records FT-1/FT-5 evidence
may they select `PROVIDER_MODE=live`, supply `LIVE_GATES_APPROVED=FT-1,FT-5` and inject
the key into a directly started Django server runtime. `make up` and all
verification commands intentionally force mock mode; they do not activate live
providers from inherited variables. Missing live configuration fails closed with 503
`LIVE_NOT_CONFIGURED`. The backend makes fixed-host HTTPS requests with an 8-second
socket timeout, an 8 MiB response cap, no redirects/retries and sanitized failures.
Search is limited to 15/min and previews to 3/min per instance. These are best-effort
guards, not global cost protection. Backend provider-response caching is disabled.
Full weather analysis and live maps still require their other documented gates.

### Approved local live app (LD-01)

The owner approved bounded loopback live development on 2026-11-26. Server-only
`backend/.env` is ignored by Git and loaded without interpolation; explicit process
environment wins. Never place credentials in Vite variables or frontend files.
`LOCAL_LIVE_APPROVED=1` works only with the exact invocation below and loopback host
allowlist. It does not authorize WSGI, deployment or release. The configured local
caps are 30 seconds, 50 locations/chunk, 12 weather attempts and 1,000 conservatively
reserved weather units per assessment. See DECISIONS.md LD-01 for evidence/scope.

In two terminals, from the repository root:

```powershell
.venv/Scripts/python.exe backend/manage.py runserver 127.0.0.1:8000 --noreload
```

```powershell
backend/.tools/node-v26.13.1-win-x64/node.exe frontend/node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5173 --strictPort frontend
```

Open http://127.0.0.1:5173, select both live search results, departure, whole cargo
pounds and interval, then **Analyze routes**. The map displays all alternatives on
OpenFreeMap; route buttons select checkpoints and ETA risk zones. Summary cards
include six risk-distance buckets, average/maximum risk, coverage, eligibility and
the backend's recommendation explanation. Missing weather stays explicit and
excludes recommendations; No Travel routes are never recommended. Analyze routes
now uses the complete route-analyses endpoint with a 49-hour area heatmap/slider.

Live provider responses and live place searches are not cached. The development
server access log records status only, without trip paths/queries. `make up`
continues to force mock; `make verify` never reads the private .env and all browser
tests block external traffic. Live smoke checks are separate owner-authorized
checks, never automated regression dependencies. The lazy MapLibre chunk includes
its own local worker asset; offline map tests do not download tiles, fonts or styles.

### Weather extension (FR-14-18, WX-01)

**Analyze routes** sends one JSON POST to `/api/v1/route-analyses`; the older
`route-previews` interfaces remain compatible for route-only/incremental consumers.
The full response follows docs/API_Contract.md, including Warning objects, an
opaque analysis ID, normalized request, ETA summaries/recommendation, and a shared
area heatmap (null only for zero routes). The browser validates the full response
and adapts warning codes for presentation. The shared synthetic full response is
`contracts/route-analysis.json`, never a live provider capture.

- Select a mile button in the checkpoint list, or a checkpoint dot on the map,
  to open ETA, unit-labelled weather, risk/drivers, load rule and missing-data
  details. Escape or the close button dismisses details. The list works with
  keyboard navigation and remains usable without WebGL.
- Route cards and the comparison table show backend eligibility/rank, distances,
  times, Severe/High miles, average/maximum risk and known-risk coverage. Partial
  averages are labelled. Selecting an alternative does not request new analysis.
- **Trip risk (at ETA)** shows checkpoint zones and markers. **Forecast heatmap**
  shows sampled Polygon areas across the entire route union at the selected clock
  time. Explore +0 through +48 hours with arrows, Home/End or PageUp/PageDown (six
  hours). Offset 0 means departure; display times include the chosen zone/offset.
  Per-hour risk counts and an accessible cell table provide a map alternative.
- The slider uses stable feature IDs, a separate external store and batched native
  MapLibre feature-state updates. It does not rebuild sources, call analysis/weather
  providers or change route summaries/ranking. Unknown has a neutral fill, distinct
  outline and No data labels. A new analysis resets the hour; mode switches preserve it.

WX-01 geometry: local equirectangular approximation at the route-union midpoint,
25-mile buffer and initial cells, doubling until at most 200 cells. Supported
route vertices are within latitude -60..60 degrees, with latitude span <=30 degrees
and unwrapped longitude span <=60 degrees; unsupported date-line/polar Polygon
representations return 422 UNSUPPORTED_GEOMETRY. This is approximate sampled weather
risk, not a continuous weather field. Enumeration is bounded before cell creation
(4,096 bounding-box candidates, 2 million segment/cell checks per attempt).

The existing live limits are unchanged. ETA weather reserves its worst-case retry
and unit allowance first. Remaining allowance may coarsen the grid; unfetched cells
remain Unknown with WEATHER_PARTIAL. A failed grid does not invalidate complete
ETA weather or alter its recommendation. Missing ETA weather does make the route
ineligible, and conclusive No Travel remains No Travel even with missing fields.
Quota exhaustion stops further dispatch; no paid fallback or response cache.
Normal hosted live analysis also requires the map gate FT-4; LD-01 permits the
existing loopback app. No production gate is passed by this implementation.

Verification uses synthetic providers and the existing external-network guard.
`forecast.spec.ts` additionally uses a local 200-area fixture to inspect actual
native states across all 49 hours, source update counts, unchanged recommendations
and request counts, and records input-to-feature-state p95 timing. It exercises
native checkpoint clicking as well as the list equivalent. Live smoke evidence
and measured outcomes are recorded separately in PROGRESS.md.
