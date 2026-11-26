"""Prove that an external browser attempt fails the real full gate and cleans up."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PROBE = """import { test } from './fixtures';

test('intentional F003 external-attempt failure probe', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(async () => {
    await fetch('https://blocked.invalid/f003-probe').catch(() => undefined);
  });
});
"""


def port_available(port: int) -> bool:
    with socket.socket() as probe:
        try:
            probe.bind(("127.0.0.1", port))
        except OSError:
            return False
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--make", default=shutil.which("make"))
    args = parser.parse_args()
    if not args.make:
        parser.error("Pass --make with the installed GNU Make executable.")
    if not all(port_available(port) for port in (8000, 4173)):
        parser.error("Stop local servers on ports 8000 and 4173 before probing.")
    descriptor, name = tempfile.mkstemp(
        prefix="f003_probe_", suffix=".spec.ts", dir=ROOT / "frontend" / "e2e"
    )
    temporary = Path(name)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as stream:
            stream.write(PROBE)
        result = subprocess.run(
            [args.make, "verify"],
            cwd=ROOT,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=180,
            check=False,
        )
        output = result.stdout + result.stderr
        report = {
            "make_exit": result.returncode,
            "all_stages_reached": all(
                f"Verification stage: {goal}" in output
                for goal in ("lint", "test", "build", "e2e")
            ),
            "browser_guard_reported_failure": (
                "No external HTTP or WebSocket attempts" in output
            ),
            "both_projects_failed": "2 failed" in output,
            "servers_stopped": all(port_available(port) for port in (8000, 4173)),
        }
        success = report["make_exit"] != 0 and all(
            value for key, value in report.items() if key != "make_exit"
        )
    finally:
        # Remove only the unique file this probe created; never touch old tests/index.
        temporary.unlink(missing_ok=True)
    report["probe_removed"] = not temporary.exists()
    destination = ROOT / "backend" / ".cache" / "f003-failure-probe.json"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0 if success and report["probe_removed"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
