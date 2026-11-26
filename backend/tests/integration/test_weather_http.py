import io
import time

import pytest

from apps.routing.tomtom import (
    ProviderBadResponse,
    ProviderQuotaExhausted,
    ProviderTimeout,
    ProviderUnavailable,
)
from apps.weather.http import WeatherHTTP


class Socket:
    def __init__(self):
        self.timeouts = []

    def settimeout(self, timeout):
        self.timeouts.append(timeout)


class Reply(io.BytesIO):
    def __init__(self, body, status=200):
        super().__init__(body)
        self.status = status


class Connection:
    def __init__(self, reply):
        self.reply = reply
        self.sock = Socket()
        self.closed = False
        self.requests = []

    def request(self, *args, **kwargs):
        self.requests.append((args, kwargs))

    def getresponse(self):
        if isinstance(self.reply, Exception):
            raise self.reply
        return self.reply

    def close(self):
        self.closed = True


def transport(monkeypatch, reply):
    connection = Connection(reply)

    def factory(host, timeout):
        assert host == "api.open-meteo.com"
        assert 0 < timeout <= 8
        return connection

    monkeypatch.setattr("apps.weather.http.http.client.HTTPSConnection", factory)
    return connection


def test_fixed_free_host_bounded_timeout_and_close(monkeypatch):
    connection = transport(monkeypatch, Reply(b'{"hourly":{}}'))
    assert WeatherHTTP().get((("timezone", "UTC"),), time.monotonic() + 30) == {
        "hourly": {}
    }
    assert connection.closed
    assert connection.requests[0][0] == ("GET", "/v1/forecast?timezone=UTC")
    assert all(0 < timeout <= 8 for timeout in connection.sock.timeouts)


@pytest.mark.parametrize(
    "reply,expected",
    [
        (Reply(b"private", 429), ProviderQuotaExhausted),
        (Reply(b"private", 403), ProviderBadResponse),
        (Reply(b"private", 302), ProviderBadResponse),
        (Reply(b"private", 500), ProviderUnavailable),
        (Reply(b"invalid"), ProviderBadResponse),
        (Reply(b"x" * (8 * 1024 * 1024 + 1)), ProviderBadResponse),
        (TimeoutError("private"), ProviderTimeout),
        (ConnectionResetError("private"), ProviderUnavailable),
    ],
)
def test_failures_sanitized_and_connection_closed(monkeypatch, reply, expected):
    connection = transport(monkeypatch, reply)
    with pytest.raises(expected) as caught:
        WeatherHTTP().get((), time.monotonic() + 30)
    assert "private" not in str(caught.value)
    assert connection.closed
    assert len(connection.requests) == 1


def test_expired_deadline_never_opens_connection(monkeypatch):
    monkeypatch.setattr(
        "apps.weather.http.http.client.HTTPSConnection",
        lambda *args, **kwargs: pytest.fail("Expired request dispatched"),
    )
    with pytest.raises(ProviderTimeout):
        WeatherHTTP().get((), 0)
