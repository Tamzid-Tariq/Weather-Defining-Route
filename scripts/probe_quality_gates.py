"""Prove real Make gates reject temporary synthetic faults, then clean up.

Run separately from other checks. Only newly created probe files are removed;
existing application/test files and the Git index are never changed.
"""

from __future__ import annotations

import argparse
import json
import os
import secrets
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


@dataclass(frozen=True)
class Probe:
    name: str
    goal: str
    directory: Path
    suffix: str
    content: str
    expected: str


def run_probe(make: str, probe: Probe, synthetic_value: str) -> dict[str, object]:
    directory = probe.directory.resolve()
    if not directory.is_relative_to(ROOT):
        raise RuntimeError("Probe directory must stay inside the repository.")
    descriptor, name = tempfile.mkstemp(
        dir=directory, prefix="test_f002_probe_", suffix=probe.suffix
    )
    path = Path(name)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as stream:
            stream.write(probe.content)
        env = os.environ.copy()
        env["NO_COLOR"] = "1"
        result = subprocess.run(
            [make, probe.goal],
            cwd=ROOT,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=120,
        )
        passed = (
            result.returncode != 0
            and probe.expected in result.stdout
            and synthetic_value not in result.stdout
        )
        return {
            "probe": probe.name,
            "command": f"make {probe.goal}",
            "exit_code": result.returncode,
            "expected_diagnostic_present": probe.expected in result.stdout,
            "synthetic_value_redacted": synthetic_value not in result.stdout,
            "passed": passed,
        }
    finally:
        if path.parent.resolve() != directory:
            raise RuntimeError("Probe path changed; cleanup was refused.")
        path.unlink(missing_ok=True)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--make", default="make", help="GNU Make executable or absolute path."
    )
    args = parser.parse_args()
    synthetic_value = "SYNTHETIC_PROBE_ONLY_" + secrets.token_hex(16)
    backend = ROOT / "backend"
    frontend = ROOT / "frontend" / "src"
    bad_type = "export const gateProbe: number = 'wrong';\n"
    probes = [
        Probe(
            "ruff_lint", "lint", backend, ".py", "missing_probe_identifier\n", "F821"
        ),
        Probe(
            "ruff_format",
            "lint",
            backend,
            ".py",
            "print( 1 )\n",
            "would be reformatted",
        ),
        Probe(
            "eslint",
            "lint",
            frontend,
            ".ts",
            "export const gateProbe: any = 1;\n",
            "no-explicit-any",
        ),
        Probe(
            "prettier",
            "lint",
            frontend,
            ".ts",
            "export const gateProbe={answer:42};\n",
            "Code style issues",
        ),
        Probe("typecheck", "lint", frontend, ".ts", bad_type, "TS2322"),
        Probe(
            "backend_test",
            "test",
            backend / "tests" / "unit",
            ".py",
            "def test_synthetic_gate_probe():\n    assert False\n",
            "test_synthetic_gate_probe",
        ),
        Probe(
            "frontend_test",
            "test",
            frontend,
            ".test.ts",
            "import { expect, it } from 'vitest';\nit('synthetic frontend gate probe', () => expect(true).toBe(false));\n",
            "synthetic frontend gate probe",
        ),
        Probe("frontend_build", "build", frontend, ".ts", bad_type, "TS2322"),
        Probe(
            "credential_scan",
            "build",
            ROOT / "scripts",
            ".py",
            f"TOMTOM_API_KEY = {synthetic_value!r}\n",
            "CREDENTIAL_LITERAL",
        ),
    ]
    results: list[dict[str, object]] = []
    report = ROOT / "backend" / ".cache" / "f002-failure-probes.json"
    try:
        for probe in probes:
            result = run_probe(args.make, probe, synthetic_value)
            results.append(result)
            print(f"{probe.name}: {'PASS' if result['passed'] else 'FAIL'}", flush=True)
            if not result["passed"]:
                return 1
        return 0
    except (OSError, RuntimeError, subprocess.TimeoutExpired):
        print("A quality probe could not complete; no success is claimed.")
        return 1
    finally:
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(json.dumps(results, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
