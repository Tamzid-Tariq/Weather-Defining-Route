"""Isolated hosted settings checks, with synthetic credentials and no real .env."""

import json
import os
import secrets
import subprocess
import sys
from pathlib import Path

import pytest
from django.http.request import validate_host

from config.environment import ALLOWED_NAMES

BACKEND = Path(__file__).resolve().parents[2]
SNAPSHOT = """
import json
from config import settings
from config.wsgi import application
from django.test import Client
from apps.analysis.providers import providers
from apps.routing.tomtom import ProviderNotConfigured
from config.local_live import local_live_enabled
try:
    mode = providers()[0]
except ProviderNotConfigured:
    mode = 'blocked'
print(json.dumps({
    'hosts': settings.ALLOWED_HOSTS,
    'debug': settings.DEBUG,
    'mode': mode,
    'local_live': local_live_enabled(),
    'health': Client().get('/api/v1/health').status_code,
}))
"""


def snapshot(**changes):
    env = {
        name: value
        for name, value in os.environ.items()
        if name not in ALLOWED_NAMES and not name.startswith("VERCEL")
    }
    env.update(
        DJANGO_SETTINGS_MODULE="config.settings_test",
        DJANGO_SECRET_KEY=secrets.token_urlsafe(32),
        DJANGO_DEBUG="1",
        DJANGO_ALLOWED_HOSTS="localhost,127.0.0.1",
        PROVIDER_MODE="mock",
        LIVE_GATES_APPROVED="",
        VERCEL="1",
        VERCEL_ENV="preview",
    )
    env.update(changes)
    result = subprocess.run(
        [sys.executable, "-c", SNAPSHOT],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
        check=True,
        timeout=10,
    )
    return json.loads(result.stdout)


def test_hosted_settings_allow_only_exact_injected_hosts_and_disable_debug():
    result = snapshot(
        VERCEL_URL="weather-preview-123.vercel.app",
        VERCEL_PROJECT_PRODUCTION_URL="weather-defining-route.vercel.app",
    )
    assert result["debug"] is False
    assert result["health"] == 200
    assert result["mode"] == "mock"
    assert validate_host("weather-preview-123.vercel.app", result["hosts"])
    assert validate_host("weather-defining-route.vercel.app", result["hosts"])
    assert not validate_host("another-project.vercel.app", result["hosts"])
    assert not validate_host("evil.weather-preview-123.vercel.app", result["hosts"])


@pytest.mark.parametrize(
    "host",
    [
        "*",
        ".vercel.app",
        "*.vercel.app",
        "https://weather.vercel.app",
        "weather.vercel.app:443",
        "weather.vercel.app/path",
        "weather.vercel.app\nexample.com",
    ],
)
def test_invalid_platform_values_never_broaden_host_allowlist(host):
    result = snapshot(VERCEL_URL=host)
    assert result["hosts"] == ["localhost", "127.0.0.1"]


def test_platform_hosts_are_ignored_outside_vercel():
    result = snapshot(VERCEL="0", VERCEL_URL="weather.vercel.app")
    assert result["hosts"] == ["localhost", "127.0.0.1"]
    assert result["debug"] is True


def test_hosted_wsgi_cannot_inherit_the_loopback_live_exception():
    result = snapshot(
        PROVIDER_MODE="live",
        LOCAL_LIVE_APPROVED="1",
        TOMTOM_API_KEY=secrets.token_urlsafe(32),
        VERCEL_URL="weather-preview.vercel.app",
    )
    assert result["local_live"] is False
    assert result["mode"] == "blocked"
    assert result["health"] == 200
