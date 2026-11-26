"""Provision browsers explicitly; run the complete local gate without downloads."""

from __future__ import annotations

import argparse
import os
import secrets
import subprocess
import sys
from pathlib import Path

from backend import dev

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT / "frontend"


def mock_environment(base: dict[str, str]) -> dict[str, str]:
    """Replace known private configuration with isolated test settings."""
    environment = os.environ.copy()
    environment.update(base)
    for name in (
        "TOMTOM_API_KEY",
        "DJANGO_SECRET_KEY",
        "VITE_TOMTOM_API_KEY",
        "VITE_DJANGO_SECRET_KEY",
    ):
        environment.pop(name, None)
    environment["DJANGO_SECRET_KEY"] = secrets.token_urlsafe(50)
    environment["DJANGO_SETTINGS_MODULE"] = "config.settings_test"
    environment["PROVIDER_MODE"] = "mock"
    environment["LIVE_GATES_APPROVED"] = ""
    environment["NO_PROXY"] = "localhost,127.0.0.1"
    return environment


def setup_browsers() -> None:
    """Only setup may download the browser revision pinned by Playwright."""
    node, _, environment = dev.node_runtime()
    cli = FRONTEND / "node_modules" / "playwright" / "cli.js"
    if not cli.is_file():
        raise RuntimeError("Locked Playwright CLI is missing. Run make setup first.")
    dev.run(
        [str(node), str(cli), "install", "chromium", "--only-shell"], env=environment
    )


def run_e2e() -> None:
    if not (FRONTEND / "dist" / "index.html").is_file():
        raise RuntimeError("Production assets are missing. Run make build first.")
    node, npm_cli, environment = dev.node_runtime()
    environment = mock_environment(environment)
    npm = [str(node), str(npm_cli), "--prefix", str(FRONTEND), "run"]
    # Playwright transpiles TypeScript without checking it. Check the harness too.
    dev.run([*npm, "typecheck:e2e"], env=environment)
    dev.run([*npm, "e2e"], env=environment)


def run_goal(goal: str) -> None:
    if goal in {"lint", "test", "build"}:
        dev.quality_checks(goal)
        if goal == "test":
            dev.run(
                [
                    str(dev.virtualenv_python()),
                    "-m",
                    "pytest",
                    "-c",
                    "backend/pytest.ini",
                    "scripts/tests",
                    "-q",
                ],
                env=mock_environment({}),
            )
    elif goal == "e2e":
        run_e2e()
    else:
        raise RuntimeError("Unknown verification stage.")


def serve_api() -> None:
    """Playwright owns this process tree; no autoreloader or live configuration."""
    dev.run(
        [
            str(dev.virtualenv_python()),
            str(ROOT / "backend" / "manage.py"),
            "runserver",
            "127.0.0.1:8000",
            "--noreload",
            "--settings=config.settings_test",
        ],
        env=mock_environment({}),
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "command",
        choices=["help", "test", "e2e", "verify", "setup-browsers", "serve-api"],
    )
    goal = parser.parse_args().command
    try:
        if goal == "verify":
            # One process sequences the gate even when Make is invoked with -j.
            for stage in ("lint", "test", "build", "e2e"):
                print(f"\nVerification stage: {stage}", flush=True)
                run_goal(stage)
        elif goal == "e2e":
            run_goal("build")
            run_goal("e2e")
        elif goal == "test":
            run_goal("test")
        elif goal == "setup-browsers":
            setup_browsers()
        elif goal == "serve-api":
            serve_api()
        else:
            print("make setup          Locked dependencies and pinned Chromium shell.")
            print(
                "make setup-browsers Provision the browser after locked dependencies."
            )
            print("make up             Local Django/Vite development in mock mode.")
            print("make lint           Ruff, ESLint, Prettier and TypeScript checks.")
            print(
                "make test           Backend, frontend and verification-harness tests."
            )
            print(
                "make build          Django check, production bundle and secret scan."
            )
            print(
                "make e2e            Fresh build and local desktop/mobile browser smoke."
            )
            print("make verify         Fail-fast lint -> test -> build -> e2e.")
            print("F003 details and CI cost controls: scripts/README.md")
        return 0
    except subprocess.CalledProcessError as error:
        print(
            f"Verification failed: a step exited with code {error.returncode}.",
            file=sys.stderr,
        )
        return 1
    except (RuntimeError, OSError) as error:
        print(f"Verification failed: {error}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
