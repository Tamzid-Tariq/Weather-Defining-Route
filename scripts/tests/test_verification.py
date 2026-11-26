"""The complete gate must stop on failures and never download during tests."""

import subprocess
import sys
from pathlib import Path

import pytest

from scripts import verify


@pytest.mark.parametrize("failure", ["lint", "test", "build", "e2e"])
def test_full_gate_stops_at_failed_stage(monkeypatch, capsys, failure):
    calls = []
    private_argument = "SYNTHETIC_ONLY_" + "x" * 32

    def stage(goal):
        calls.append(goal)
        if goal == failure:
            raise subprocess.CalledProcessError(9, [private_argument])

    monkeypatch.setattr(verify, "run_goal", stage)
    monkeypatch.setattr(sys, "argv", ["verify", "verify"])
    assert verify.main() == 1
    stages = ["lint", "test", "build", "e2e"]
    assert calls == stages[: stages.index(failure) + 1]
    assert private_argument not in capsys.readouterr().err


def test_full_gate_runs_all_stages_in_order(monkeypatch):
    calls = []
    monkeypatch.setattr(verify, "run_goal", calls.append)
    monkeypatch.setattr(sys, "argv", ["verify", "verify"])
    assert verify.main() == 0
    assert calls == ["lint", "test", "build", "e2e"]


def test_standalone_e2e_builds_fresh_assets_first(monkeypatch):
    calls = []
    monkeypatch.setattr(verify, "run_goal", calls.append)
    monkeypatch.setattr(sys, "argv", ["verify", "e2e"])
    assert verify.main() == 0
    assert calls == ["build", "e2e"]


@pytest.fixture
def commands(monkeypatch, tmp_path):
    frontend = tmp_path / "frontend"
    (frontend / "dist").mkdir(parents=True)
    (frontend / "dist" / "index.html").write_text("<html></html>")
    cli = frontend / "node_modules" / "playwright" / "cli.js"
    cli.parent.mkdir(parents=True)
    cli.write_text("// synthetic installed CLI")
    monkeypatch.setattr(verify, "FRONTEND", frontend)
    monkeypatch.setattr(verify.dev, "virtualenv_python", lambda: Path(sys.executable))
    monkeypatch.setattr(
        verify.dev, "node_runtime", lambda: (Path("node"), Path("npm-cli.js"), {})
    )
    calls = []
    monkeypatch.setattr(
        verify.dev, "run", lambda command, **kwargs: calls.append(command)
    )
    return calls


def test_browser_download_is_an_explicit_provisioning_step(commands):
    verify.setup_browsers()
    assert len(commands) == 1
    assert commands[0][-3:] == ["install", "chromium", "--only-shell"]


def test_e2e_typechecks_before_running_without_downloading(commands):
    verify.run_e2e()
    assert [command[-1] for command in commands] == ["typecheck:e2e", "e2e"]
    assert all(
        "install" not in command and "npx" not in command for command in commands
    )


@pytest.mark.parametrize("failure_step", [0, 1])
def test_e2e_substep_failure_propagates(monkeypatch, commands, failure_step):
    calls = []

    def run(command, **kwargs):
        calls.append(command)
        if len(calls) == failure_step + 1:
            raise subprocess.CalledProcessError(3, command)

    monkeypatch.setattr(verify.dev, "run", run)
    with pytest.raises(subprocess.CalledProcessError):
        verify.run_e2e()
    assert len(calls) == failure_step + 1


def test_e2e_rejects_missing_build_before_starting_servers(commands):
    (verify.FRONTEND / "dist" / "index.html").unlink()
    with pytest.raises(RuntimeError, match="make build"):
        verify.run_e2e()
    assert commands == []


def test_browser_setup_rejects_missing_locked_cli(commands):
    (verify.FRONTEND / "node_modules" / "playwright" / "cli.js").unlink()
    with pytest.raises(RuntimeError, match="make setup"):
        verify.setup_browsers()
    assert commands == []


def test_mock_environment_replaces_provider_configuration(monkeypatch):
    names = [
        "TOMTOM_API_KEY",
        "DJANGO_SECRET_KEY",
        "VITE_TOMTOM_API_KEY",
        "VITE_DJANGO_SECRET_KEY",
    ]
    for name in names:
        monkeypatch.setenv(name, "synthetic-owner-value")
    monkeypatch.setenv("PROVIDER_MODE", "live")
    monkeypatch.setenv("LIVE_GATES_APPROVED", "FT-1,FT-2")
    environment = verify.mock_environment({})
    assert environment["PROVIDER_MODE"] == "mock"
    assert environment["LIVE_GATES_APPROVED"] == ""
    assert environment["DJANGO_SETTINGS_MODULE"] == "config.settings_test"
    assert all(environment.get(name) != "synthetic-owner-value" for name in names)
    assert all(name not in environment for name in names if name != "DJANGO_SECRET_KEY")


def test_backend_tests_must_pass_before_harness_tests(monkeypatch, commands):
    def fail(goal):
        assert goal == "test"
        raise subprocess.CalledProcessError(4, ["synthetic"])

    monkeypatch.setattr(verify.dev, "quality_checks", fail)
    with pytest.raises(subprocess.CalledProcessError):
        verify.run_goal("test")
    assert commands == []
