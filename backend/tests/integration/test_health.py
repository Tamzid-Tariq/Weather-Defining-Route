"""Process readiness is independent of credentials, provider access and a DB."""

import pytest
from django.test import Client


def test_health_returns_only_the_public_contract(client: Client) -> None:
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.headers["Content-Type"] == "application/json"
    assert response.json() == {"status": "ok"}


def test_health_needs_no_provider_configuration(
    client: Client, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.delenv("TOMTOM_API_KEY", raising=False)
    monkeypatch.delenv("LIVE_GATES_APPROVED", raising=False)

    assert client.get("/api/v1/health").json() == {"status": "ok"}
