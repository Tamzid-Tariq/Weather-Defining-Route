import sys

import pytest

from apps.analysis.assessment import live_budget
from apps.routing.tomtom import ProviderNotConfigured
from config.local_live import local_live_enabled


@pytest.fixture
def local_config(monkeypatch):
    monkeypatch.setenv("LOCAL_LIVE_APPROVED", "1")
    monkeypatch.setenv("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
    monkeypatch.setenv("LIVE_GATES_APPROVED", "")
    monkeypatch.setattr(
        sys, "argv", ["manage.py", "runserver", "127.0.0.1:8000", "--noreload"]
    )
    for name, value in {
        "WEATHER_CHUNK_SIZE": "50",
        "WEATHER_MAX_HTTP_ATTEMPTS": "12",
        "WEATHER_MAX_BILLABLE_UNITS_PER_ANALYSIS": "1000",
        "ANALYSIS_DEADLINE_S": "30",
    }.items():
        monkeypatch.setenv(name, value)


def test_approved_loopback_invocation_and_budget(local_config):
    assert local_live_enabled()
    assert live_budget().deadline_s == 30


@pytest.mark.parametrize(
    "argv",
    [
        ["gunicorn", "config.wsgi"],
        ["manage.py", "runserver", "0.0.0.0:8000"],
        ["manage.py", "runserver"],
    ],
)
def test_hosted_or_other_bindings_cannot_use_exception(local_config, monkeypatch, argv):
    monkeypatch.setattr(sys, "argv", argv)
    assert not local_live_enabled()
    with pytest.raises(ProviderNotConfigured):
        live_budget()


@pytest.mark.parametrize(
    "name,value",
    [
        ("LOCAL_LIVE_APPROVED", "0"),
        ("DJANGO_ALLOWED_HOSTS", "*"),
        ("DJANGO_ALLOWED_HOSTS", "example.com"),
    ],
)
def test_approval_and_loopback_hosts_required(local_config, monkeypatch, name, value):
    monkeypatch.setenv(name, value)
    assert not local_live_enabled()


@pytest.mark.parametrize(
    "name,value",
    [
        ("WEATHER_CHUNK_SIZE", "51"),
        ("WEATHER_MAX_HTTP_ATTEMPTS", "13"),
        ("WEATHER_MAX_BILLABLE_UNITS_PER_ANALYSIS", "1001"),
        ("ANALYSIS_DEADLINE_S", "31"),
        ("ANALYSIS_DEADLINE_S", "0"),
        ("ANALYSIS_DEADLINE_S", "bad"),
    ],
)
def test_local_limits_cannot_exceed_owner_approval(
    local_config, monkeypatch, name, value
):
    monkeypatch.setenv(name, value)
    with pytest.raises(ProviderNotConfigured):
        live_budget()
