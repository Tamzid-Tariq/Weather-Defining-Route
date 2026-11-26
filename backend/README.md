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

F003 establishes E2E, CI and the complete `make verify` gate. Those targets remain
unavailable until F003 is approved and implemented.
