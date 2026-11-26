"""Portable setup, paired development servers and fail-fast quality commands."""

from __future__ import annotations

import argparse
import json
import os
import secrets
import shutil
import socket
import subprocess
import sys
import time
import venv
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"
VENV = ROOT / ".venv"
TOOLS = ROOT / "backend" / ".tools"


def run(command: list[str], *, env: dict[str, str] | None = None) -> None:
    subprocess.run(command, cwd=ROOT, env=env, check=True)


def python_version(executable: Path) -> str:
    return subprocess.check_output(
        [str(executable), "-c", "import platform; print(platform.python_version())"],
        text=True,
    ).strip()


def pinned_python() -> Path:
    expected = (ROOT / ".python-version").read_text().strip()
    local = TOOLS / f"python-{expected}" / "python.exe"
    candidate = local if os.name == "nt" and local.is_file() else Path(sys.executable)
    if python_version(candidate) != expected:
        raise RuntimeError(
            f"Python {expected} is required. Select it with PYTHON when invoking Make."
        )
    return candidate


def virtualenv_python() -> Path:
    executable = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not executable.is_file():
        raise RuntimeError("Run make setup first to create .venv.")
    expected = (ROOT / ".python-version").read_text().strip()
    if python_version(executable) != expected:
        raise RuntimeError(
            f"Existing .venv does not use Python {expected}; it has been left untouched."
        )
    return executable


def node_runtime() -> tuple[Path, Path, dict[str, str]]:
    expected = (ROOT / ".nvmrc").read_text().strip()
    local = TOOLS / f"node-v{expected}-win-x64" / "node.exe"
    installed = shutil.which("node")
    if os.name == "nt" and local.is_file():
        node = local
    elif installed:
        node = Path(installed).resolve()
    else:
        raise RuntimeError(f"Install Node {expected} before running setup.")
    actual = subprocess.check_output([str(node), "--version"], text=True).strip()
    if actual != f"v{expected}":
        raise RuntimeError(f"Node {expected} is required; found {actual}.")
    npm_cli = node.parent / "node_modules" / "npm" / "bin" / "npm-cli.js"
    if not npm_cli.is_file():
        # Standard Linux/macOS installs place npm in ../lib/node_modules.
        npm_cli = (
            node.parent.parent / "lib" / "node_modules" / "npm" / "bin" / "npm-cli.js"
        )
    if not npm_cli.is_file():
        raise RuntimeError("The selected Node installation must include npm.")
    package = json.loads((FRONTEND / "package.json").read_text())
    npm_version = subprocess.check_output(
        [str(node), str(npm_cli), "--version"], text=True
    ).strip()
    if npm_version != package["packageManager"].removeprefix("npm@"):
        raise RuntimeError(
            f"Expected {package['packageManager']}; found npm {npm_version}."
        )
    env = os.environ.copy()
    env["PATH"] = str(node.parent) + os.pathsep + env.get("PATH", "")
    return node, npm_cli, env


def setup() -> None:
    """Install only locked packages; never execute package installation scripts."""
    interpreter = pinned_python()
    node, npm_cli, env = node_runtime()
    for lock in (
        ROOT / "backend" / "requirements.lock",
        FRONTEND / "package-lock.json",
    ):
        if not lock.is_file():
            raise RuntimeError(f"Required dependency lockfile is missing: {lock.name}")
    if not VENV.exists():
        # Use the pinned interpreter, even when Make was launched by another Python.
        if Path(sys.executable).resolve() == interpreter.resolve():
            venv.create(VENV, with_pip=True)
        else:
            run([str(interpreter), "-m", "venv", str(VENV)])
    python = virtualenv_python()
    run(
        [
            str(python),
            "-m",
            "pip",
            "install",
            "--disable-pip-version-check",
            "--require-hashes",
            "--only-binary=:all:",
            "-r",
            str(ROOT / "backend" / "requirements.lock"),
        ]
    )
    run(
        [
            str(node),
            str(npm_cli),
            "--prefix",
            str(FRONTEND),
            "ci",
            "--ignore-scripts",
            "--no-audit",
        ],
        env=env,
    )
    print("Setup complete. Run make up. Startup uses mock mode and no provider calls.")


def require_free_ports() -> None:
    for port in (8000, 5173):
        with socket.socket() as probe:
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                raise RuntimeError(
                    f"Port {port} is in use. Stop its owner before running make up."
                ) from None


def stop(process: subprocess.Popen) -> None:
    if process.poll() is None:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()


def up() -> None:
    python = virtualenv_python()
    node, _, env = node_runtime()
    vite = FRONTEND / "node_modules" / "vite" / "bin" / "vite.js"
    if not vite.is_file():
        raise RuntimeError("Run make setup first to install frontend dependencies.")
    require_free_ports()
    env["DJANGO_SETTINGS_MODULE"] = "config.settings"
    env["DJANGO_DEBUG"] = "1"
    env["DJANGO_ALLOWED_HOSTS"] = "localhost,127.0.0.1"
    env.setdefault("DJANGO_SECRET_KEY", secrets.token_urlsafe(50))
    env["PROVIDER_MODE"] = "mock"
    env["LIVE_GATES_APPROVED"] = ""
    commands = [
        [
            str(python),
            str(ROOT / "backend" / "manage.py"),
            "runserver",
            "127.0.0.1:8000",
            "--noreload",
        ],
        [str(node), str(vite), "--host", "127.0.0.1", "--port", "5173", "--strictPort"],
    ]
    processes: list[subprocess.Popen] = []
    print(
        "App: http://127.0.0.1:5173 | API: http://127.0.0.1:8000/api/v1/health",
        flush=True,
    )
    print("Development only, mock mode. Ctrl+C stops both servers.", flush=True)
    try:
        for index, command in enumerate(commands):
            processes.append(
                subprocess.Popen(command, cwd=ROOT if index == 0 else FRONTEND, env=env)
            )
        while True:
            for process in processes:
                code = process.poll()
                if code is not None:
                    raise RuntimeError(f"A development server exited (code {code}).")
            time.sleep(0.2)
    except KeyboardInterrupt:
        print("\nStopping development servers.")
    finally:
        for process in reversed(processes):
            stop(process)


def quality_checks(goal: str) -> None:
    python = str(virtualenv_python())
    node, npm_cli, env = node_runtime()
    npm = [str(node), str(npm_cli), "--prefix", str(FRONTEND), "run"]
    env["PROVIDER_MODE"] = "mock"
    env["LIVE_GATES_APPROVED"] = ""
    env["DJANGO_SETTINGS_MODULE"] = "config.settings_test"
    ruff = [python, "-m", "ruff"]
    ruff_options = ["--no-cache", "--config", str(ROOT / "backend" / "pyproject.toml")]
    if goal == "lint":
        commands = [
            [*ruff, "check", *ruff_options, "backend", "scripts"],
            [*ruff, "format", "--check", *ruff_options, "backend", "scripts"],
            [*npm, "lint"],
            [*npm, "format:check"],
            [*npm, "typecheck"],
        ]
    elif goal == "test":
        commands = [
            [python, "-m", "pytest", "backend/tests", "-q"],
            [*npm, "test", "--", "--run"],
        ]
    elif goal == "build":
        # These are synthetic values only. Never inspect or pass actual keys to a scan.
        sentinel = "F002_SYNTHETIC_ONLY_" + secrets.token_hex(16)
        for name in (
            "TOMTOM_API_KEY",
            "DJANGO_SECRET_KEY",
            "VITE_TOMTOM_API_KEY",
            "VITE_DJANGO_SECRET_KEY",
        ):
            env[name] = sentinel
        commands = [
            [
                python,
                str(ROOT / "backend" / "manage.py"),
                "check",
                "--settings=config.settings_test",
            ],
            [*npm, "build"],
            [
                python,
                str(ROOT / "scripts" / "secret_scan.py"),
                "--root",
                str(ROOT),
                "--sentinel",
                sentinel,
            ],
        ]
    else:
        raise RuntimeError("Unknown quality command.")
    for command in commands:
        run(command, env=env)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command", choices=["help", "setup", "up", "lint", "test", "build"]
    )
    command = parser.parse_args().command
    try:
        if command == "setup":
            setup()
        elif command == "up":
            up()
        elif command in {"lint", "test", "build"}:
            quality_checks(command)
        else:
            print(
                "make setup  Install locked Python/npm dependencies into local environments."
            )
            print(
                "make up     Start Django + Vite on loopback in mock mode; Ctrl+C stops both."
            )
            print(
                "make lint   Ruff, ESLint, Prettier and TypeScript checks; no auto-fixes."
            )
            print("make test   Backend pytest and frontend Vitest; no watch mode.")
            print(
                "make build  Django checks, frontend build and redacted credential/sentinel scan."
            )
            print("F003 adds E2E/CI/make verify.")
        return 0
    except subprocess.CalledProcessError as error:
        print(
            f"Development command failed: a step exited with code {error.returncode}.",
            file=sys.stderr,
        )
        return 1
    except (RuntimeError, OSError) as error:
        print(f"Development command failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
