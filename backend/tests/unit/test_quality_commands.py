"""Every failed quality step must stop the gate and produce a nonzero exit."""

import subprocess
import sys
from pathlib import Path

import pytest

import dev


@pytest.mark.parametrize(
    ("goal", "failure_step"),
    [("lint", step) for step in range(5)]
    + [("test", step) for step in range(2)]
    + [("build", step) for step in range(3)],
)
def test_failure_at_each_quality_step_is_propagated(
    monkeypatch: pytest.MonkeyPatch,
    goal: str,
    failure_step: int,
    capsys: pytest.CaptureFixture[str],
) -> None:
    calls = 0
    synthetic_argument = "SYNTHETIC_ARGUMENT_" + "x" * 32

    def fail_at_step(command: list[str], **kwargs: object) -> None:
        nonlocal calls
        calls += 1
        if calls == failure_step + 1:
            raise subprocess.CalledProcessError(7, [*command, synthetic_argument])

    monkeypatch.setattr(dev, "virtualenv_python", lambda: Path(sys.executable))
    monkeypatch.setattr(dev, "node_runtime", lambda: (Path("node"), Path("npm"), {}))
    monkeypatch.setattr(dev, "run", fail_at_step)
    monkeypatch.setattr(sys, "argv", ["dev.py", goal])

    assert dev.main() == 1
    assert calls == failure_step + 1
    assert synthetic_argument not in capsys.readouterr().err
