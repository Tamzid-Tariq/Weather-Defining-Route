import pytest

from apps.routing.probe import main


@pytest.mark.parametrize(
    "flags", [[], ["--confirm-freemium"], ["--confirm-terms-reviewed"]]
)
def test_probe_cannot_run_without_both_owner_confirmations(monkeypatch, flags, capsys):
    monkeypatch.setattr("sys.argv", ["probe", *flags])
    assert main() == 2
    assert "BLOCKED" in capsys.readouterr().out


def test_probe_cannot_run_without_server_key(monkeypatch, capsys):
    monkeypatch.setattr(
        "sys.argv", ["probe", "--confirm-freemium", "--confirm-terms-reviewed"]
    )
    monkeypatch.delenv("TOMTOM_API_KEY", raising=False)
    assert main() == 2
    assert "BLOCKED" in capsys.readouterr().out
