"""Single fixed-host request, no retries, no redirects and no raw error exposure."""

import json
import logging
import os
import time
from contextlib import contextmanager
from contextvars import ContextVar
from http.client import HTTPException
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from django.core.cache import caches

from apps.routing.tomtom import (
    ProviderAccessRejected,
    ProviderBadResponse,
    ProviderHTTPError,
    ProviderQuotaExhausted,
    ProviderResponseTooLarge,
    ProviderTimeout,
    ProviderUnavailable,
)
from config.provider_limits import configured_limit, reserve_daily

MAX_BODY_BYTES = 8 * 1024 * 1024
_deadline: ContextVar[float | None] = ContextVar("routing_deadline", default=None)


@contextmanager
def routing_deadline(expires_at: float):
    """Request-local transport bound; never shared between concurrent requests."""
    token = _deadline.set(expires_at)
    try:
        yield
    finally:
        _deadline.reset(token)


def remaining_timeout(maximum: float = 8, expires_at: float | None = None) -> float:
    deadline = _deadline.get()
    now = time.monotonic()
    remaining = maximum if deadline is None else min(maximum, deadline - now)
    if expires_at is not None:
        remaining = min(remaining, expires_at - now)
    if remaining <= 0:
        raise ProviderTimeout()
    return remaining


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class TomTomHTTP:
    def __init__(self, api_key: str):
        self._api_key = api_key

    def get(self, path: str, params: tuple[tuple[str, str], ...]) -> object:
        if not path.startswith(
            ("/routing/1/calculateRoute/", "/search/2/search/")
        ) or any(c in path for c in ("?", "#", "\r", "\n")):
            raise ValueError("Only approved TomTom resource paths are allowed.")
        # A longer routing wait requires the application's absolute deadline.
        # Standalone transports and search retain their eight-second default.
        bounded_routing = path.startswith("/routing/") and _deadline.get() is not None
        maximum = 20 if bounded_routing else 8
        expires_at = time.monotonic() + maximum if bounded_routing else None
        remaining_timeout(maximum, expires_at)
        if os.environ.get("PROVIDER_MODE") == "live":
            if caches["provider_limits"].get("tomtom-access-rejected"):
                raise ProviderAccessRejected()
            routing = path.startswith("/routing/")
            reserve_daily(
                "tomtom-routing" if routing else "tomtom-search",
                1,
                configured_limit(
                    "TOMTOM_ROUTING_DAILY_LIMIT"
                    if routing
                    else "TOMTOM_SEARCH_DAILY_LIMIT",
                    100,
                ),
            )
        query = urlencode(params + (("key", self._api_key),))
        request = Request(
            "https://api.tomtom.com" + path + "?" + query,
            headers={"Accept": "application/json"},
        )
        try:
            timeout = remaining_timeout(maximum, expires_at)
            with build_opener(NoRedirect()).open(request, timeout=timeout) as response:
                if _deadline.get() is None:
                    body = response.read(MAX_BODY_BYTES + 1)
                else:
                    chunks, size = [], 0
                    while True:
                        timeout = remaining_timeout(maximum, expires_at)
                        # urllib's HTTPS response retains the underlying socket.
                        network_socket = getattr(
                            getattr(getattr(response, "fp", None), "raw", None),
                            "_sock",
                            None,
                        )
                        if network_socket is not None:
                            network_socket.settimeout(timeout)
                        block = response.read1(min(65536, MAX_BODY_BYTES + 1 - size))
                        if not block:
                            if getattr(response, "length", None):
                                raise ProviderBadResponse(
                                    "Provider response was truncated."
                                )
                            break
                        chunks.append(block)
                        size += len(block)
                        if size > MAX_BODY_BYTES:
                            raise ProviderResponseTooLarge(
                                "Provider response exceeds the size limit."
                            )
                    body = b"".join(chunks)
                    remaining_timeout(maximum, expires_at)
            if len(body) > MAX_BODY_BYTES:
                raise ProviderResponseTooLarge(
                    "Provider response exceeds the size limit."
                )
            value = json.loads(body)
            remaining_timeout(maximum, expires_at)
            return value
        except HTTPError as error:
            if error.code in {401, 402, 403, 451}:
                if os.environ.get("PROVIDER_MODE") == "live":
                    caches["provider_limits"].set(
                        "tomtom-access-rejected", True, timeout=None
                    )
                logging.getLogger(__name__).error(
                    "tomtom_access_rejected status=%s", error.code
                )
                raise ProviderAccessRejected(error.code) from None
            if error.code == 429:
                delay = error.headers.get("Retry-After", "") if error.headers else ""
                retry_after = (
                    int(delay)
                    if delay.isascii() and delay.isdecimal() and len(delay) <= 8
                    else None
                )
                raise ProviderQuotaExhausted(retry_after=retry_after) from None
            raise ProviderHTTPError(error.code) from None
        except TimeoutError:
            raise ProviderTimeout() from None
        except URLError as error:
            if isinstance(error.reason, TimeoutError):
                raise ProviderTimeout() from None
            raise ProviderUnavailable() from None
        except (OSError, HTTPException):
            raise ProviderUnavailable() from None
        except (ValueError, UnicodeError, RecursionError):
            raise ProviderBadResponse("Provider returned invalid JSON.") from None
