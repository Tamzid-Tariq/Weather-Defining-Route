# Verification and browser setup

Run commands from the repository root with the pinned Python/Node runtimes and
GNU Make described in `backend/README.md`.

```sh
make setup   # hashed Python lock, npm ci --ignore-scripts, pinned Chromium shell
make verify  # lint -> tests -> build/credential scan -> browser tests
make e2e     # fresh production build, then browser tests
```

`make setup-browsers` explicitly provisions the Chromium headless shell belonging
to locked Playwright 1.65.1. Setup requires approved network access; test commands
never install packages or browser binaries. Linux machines must already have the
[Playwright system libraries](https://playwright.dev/docs/browsers#system-requirements).
The project does not invoke elevated OS package installation.

`make verify` sequences stages in one Python process, including when Make uses
`-j`. A failure stops subsequent stages and returns nonzero. `make test` also runs
the Python verification-harness tests under `scripts/tests/`. Lint checks all
Python scripts and the frontend browser harness. Playwright transpilation does
not check types, so both lint and E2E run the dedicated E2E TypeScript project.
Existing application tests remain unchanged.

To run a specific browser test after `make build`, select the pinned Node/npm on
PATH and use:

```sh
npm --prefix frontend run e2e -- smoke.spec.ts
```

Playwright automatically starts Django with isolated test settings on
`127.0.0.1:8000` and Vite's production preview on `127.0.0.1:4173`. Preview uses
the existing same-origin `/api` proxy. It refuses to reuse an existing server and
owns teardown of its process trees. Stop `make up` before setup/E2E; Windows may
otherwise hold native npm modules open, and port 8000 would be occupied.

The desktop (1280 x 800) and mobile (390 x 844) Chromium projects check the actual
development-preview UI, horizontal overflow, runtime errors and the real health
response through the browser/proxy/Django path. They do not mock the health API.

Browser contexts block service workers and intercept HTTP requests before allowing
only the exact local preview origin. WebSocket attempts are blocked. Unexpected
external attempts fail smoke tests even when the UI still renders. A separate
negative test proves fetch/WebSocket blocking against reserved `.invalid` names.
This guard covers the test browser contexts; it is not an OS firewall or a claim
that arbitrary backend code cannot access the internet. Backend unit/integration
tests retain their existing socket-denial fixture. The test server forces mock
mode and replaces known private configuration with synthetic test settings.

`contracts/map-style.json` is a synthetic MapLibre style with no data sources,
tiles, sprites, glyphs or remote URLs. The browser fixture fulfills only its local
fixture path. Its loading/contents are tested; the application has no map yet, so
F003 makes no map-rendering, routing, weather, accessibility-audit or slider
performance claim. Those checks belong to later approved features.

Browser results are written to ignored `frontend/test-results/e2e-results.json`.
Each UI smoke case saves `preview.png` under its artifact directory. Failure traces
and screenshots stay local; they contain only the synthetic preview test session.
Do not copy real credentials or live trip information into fixtures/reports.

# GitHub Actions and the zero-cost constraint

`.github/workflows/ci.yml` uses SHA-pinned official checkout/setup actions, the
repository runtime pins, read-only repository permissions, `make setup`, then
`make verify`. No provider secrets, persistent Git credentials, cache uploads,
artifact uploads, deployment or paid add-ons are configured. The job has a
15-minute bound, one browser worker and cancellation of superseded runs.

The repository is private. GitHub-hosted private jobs consume the account's
included allowance and can incur overages; the repository cannot enforce the
account's billing controls. See [GitHub Actions billing](https://docs.github.com/en/billing/concepts/product-billing/github-actions).

The initial workflow therefore has **manual dispatch only**. Before dispatching,
the owner must verify available free allowance and enforced no-charge/zero-overage
account controls. `zero_cost_confirmed` defaults to false and must be explicitly
selected true before the job can allocate a hosted runner. Leaving it false skips
the job and provides **no verification evidence**. This is not an automatic PR
status check. Do not enable automatic triggers or change billing controls without
owner approval and verified $0 eligibility.

A local `make verify` pass proves the local pipeline. A hosted CI pass must be
reported separately after an authorized dispatch; the workflow source alone does
not prove that the GitHub runner image or account configuration works.

Primary references: [Playwright web servers](https://playwright.dev/docs/test-webserver),
[network routing](https://playwright.dev/docs/network),
[TypeScript checking](https://playwright.dev/docs/test-typescript), and
[Vite preview proxy](https://vite.dev/config/preview-options#preview-proxy).

# Deliberate full-gate failure check

```sh
python scripts/probe_verification.py --make /path/to/make
```

The optional probe creates one uniquely named disposable browser test that catches
an intercepted external fetch. The real `make verify` must reach E2E, fail through
the network guard in both viewport projects, return nonzero, and leave both local
ports available. The probe removes only its own file in `finally` and records
value-free results under ignored `backend/.cache/f003-failure-probe.json`. It
does not modify existing tests or the Git index. A probe exit of 0 means the
deliberately faulty verification failed as expected; rerun `make verify` afterward
to restore normal passing evidence and screenshots.
