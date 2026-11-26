import os

import pytest

from config.environment import load_environment


def test_tests_never_open_the_real_environment_file(monkeypatch):
    monkeypatch.setenv("DJANGO_SETTINGS_MODULE", "config.settings_test")
    monkeypatch.setattr(
        "pathlib.Path.exists", lambda *_: pytest.fail("Tests opened .env")
    )
    load_environment()


def test_explicit_environment_wins_and_values_are_literal(tmp_path, monkeypatch):
    monkeypatch.setenv("DJANGO_SETTINGS_MODULE", "config.settings")
    monkeypatch.setenv("PROVIDER_MODE", "mock")
    monkeypatch.delenv("LIVE_GATES_APPROVED", raising=False)
    path = tmp_path / "sample.env"
    path.write_text('PROVIDER_MODE=live\nLIVE_GATES_APPROVED="literal-$value"\n')
    load_environment(path)
    assert os.environ["PROVIDER_MODE"] == "mock"
    assert os.environ["LIVE_GATES_APPROVED"] == "literal-$value"


@pytest.mark.parametrize(
    "content",
    [
        "VITE_PRIVATE=bad",
        "PROVIDER_MODE=mock\nPROVIDER_MODE=live",
        "PROVIDER_MODE='bad",
    ],
)
def test_invalid_config_errors_never_echo_values(tmp_path, monkeypatch, content):
    monkeypatch.setenv("DJANGO_SETTINGS_MODULE", "config.settings")
    path = tmp_path / "sample.env"
    path.write_text(content)
    with pytest.raises(ValueError) as caught:
        load_environment(path)
    assert content not in str(caught.value)
