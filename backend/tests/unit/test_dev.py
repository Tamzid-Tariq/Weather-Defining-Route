"""A failed development server must not leave its sibling running."""

import sys
from pathlib import Path

import pytest

import dev


class FakeServer:
    def __init__(self, returncode: int | None) -> None:
        self.returncode = returncode
        self.terminated = False

    def poll(self) -> int | None:
        return self.returncode

    def terminate(self) -> None:
        self.terminated = True
        self.returncode = 0

    def wait(self, timeout: int) -> int:
        assert self.returncode is not None
        return self.returncode


def test_server_failure_stops_sibling_and_exits_nonzero(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    vite = tmp_path / "node_modules" / "vite" / "bin" / "vite.js"
    vite.parent.mkdir(parents=True)
    vite.touch()
    backend, frontend = FakeServer(None), FakeServer(7)
    children = iter((backend, frontend))
    monkeypatch.setattr(dev, "FRONTEND", tmp_path)
    monkeypatch.setattr(dev, "virtualenv_python", lambda: Path(sys.executable))
    monkeypatch.setattr(dev, "node_runtime", lambda: (Path("node"), Path("npm"), {}))
    monkeypatch.setattr(dev, "require_free_ports", lambda: None)
    monkeypatch.setattr(dev.subprocess, "Popen", lambda *args, **kwargs: next(children))
    monkeypatch.setattr(sys, "argv", ["dev.py", "up"])

    assert dev.main() == 1
    assert backend.terminated
    assert not frontend.terminated
