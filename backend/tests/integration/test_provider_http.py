import io
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlparse

import pytest

from apps.routing.http import MAX_BODY_BYTES, NoRedirect, TomTomHTTP
from apps.routing.tomtom import (
    ProviderBadResponse,
    ProviderQuotaExhausted,
    ProviderTimeout,
    ProviderUnavailable,
)


def test_fixed_https_host_bounded_read_timeout_and_no_redirects(monkeypatch):
    calls = []

    class Reply(io.BytesIO):
        def read(self, size=-1):
            assert size == MAX_BODY_BYTES + 1
            return super().read(size)

    class Opener:
        def open(self, request, timeout):
            calls.append((request, timeout))
            return Reply(b'{"routes":[]}')

    def opener(handler):
        assert isinstance(handler, NoRedirect)
        return Opener()

    monkeypatch.setattr("apps.routing.http.build_opener", opener)
    result = TomTomHTTP("unit-placeholder").get(
        "/routing/1/calculateRoute/0,0:1,1/json", ()
    )
    assert result == {"routes": []}
    assert len(calls) == 1
    request, timeout = calls[0]
    parsed = urlparse(request.full_url)
    assert parsed.scheme == "https" and parsed.netloc == "api.tomtom.com"
    assert parse_qs(parsed.query)["key"] == ["unit-placeholder"]
    assert timeout == 8
    assert (
        NoRedirect().redirect_request(
            None, None, 302, "", {}, "https://example.invalid"
        )
        is None
    )


@pytest.mark.parametrize(
    ("failure", "expected"),
    [
        (HTTPError("private", 429, "private", {}, None), ProviderQuotaExhausted),
        (HTTPError("private", 403, "private", {}, None), ProviderUnavailable),
        (HTTPError("private", 500, "private", {}, None), ProviderUnavailable),
        (URLError("private"), ProviderUnavailable),
        (TimeoutError("private"), ProviderTimeout),
        (ConnectionResetError("private"), ProviderUnavailable),
    ],
)
def test_transport_failure_sanitized_with_one_attempt(monkeypatch, failure, expected):
    calls = []

    class Opener:
        def open(self, *args, **kwargs):
            calls.append(1)
            raise failure

    monkeypatch.setattr("apps.routing.http.build_opener", lambda handler: Opener())
    with pytest.raises(expected) as caught:
        TomTomHTTP("unit-placeholder").get("/search/2/search/abc.json", ())
    assert "private" not in str(caught.value)
    assert len(calls) == 1


@pytest.mark.parametrize("body", [b"invalid", b"x" * (MAX_BODY_BYTES + 1)])
def test_invalid_or_oversize_body_is_not_valid_success(monkeypatch, body):
    class Opener:
        def open(self, *args, **kwargs):
            return io.BytesIO(body)

    monkeypatch.setattr("apps.routing.http.build_opener", lambda handler: Opener())
    with pytest.raises(ProviderBadResponse):
        TomTomHTTP("unit-placeholder").get("/search/2/search/abc.json", ())


@pytest.mark.parametrize(
    "path",
    [
        "https://example.invalid",
        "//example.invalid",
        "/search/2/search/abc.json?override=yes",
        "/routing/1/calculateRoute/\n",
    ],
)
def test_unapproved_paths_rejected_before_network(path):
    with pytest.raises(ValueError):
        TomTomHTTP("unit-placeholder").get(path, ())
