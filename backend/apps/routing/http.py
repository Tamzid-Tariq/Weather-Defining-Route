"""Single fixed-host request, no retries, no redirects and no raw error exposure."""

import json
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from apps.routing.tomtom import (
    ProviderBadResponse,
    ProviderQuotaExhausted,
    ProviderTimeout,
    ProviderUnavailable,
)

MAX_BODY_BYTES = 8 * 1024 * 1024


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
        query = urlencode(params + (("key", self._api_key),))
        request = Request(
            "https://api.tomtom.com" + path + "?" + query,
            headers={"Accept": "application/json"},
        )
        try:
            with build_opener(NoRedirect()).open(request, timeout=8) as response:
                body = response.read(MAX_BODY_BYTES + 1)
            if len(body) > MAX_BODY_BYTES:
                raise ProviderBadResponse("Provider response exceeds the size limit.")
            return json.loads(body)
        except HTTPError as error:
            if error.code == 429:
                delay = error.headers.get("Retry-After", "") if error.headers else ""
                retry_after = (
                    int(delay)
                    if delay.isascii() and delay.isdecimal() and len(delay) <= 8
                    else None
                )
                raise ProviderQuotaExhausted(retry_after=retry_after) from None
            raise ProviderUnavailable() from None
        except TimeoutError:
            raise ProviderTimeout() from None
        except URLError as error:
            if isinstance(error.reason, TimeoutError):
                raise ProviderTimeout() from None
            raise ProviderUnavailable() from None
        except OSError:
            raise ProviderUnavailable() from None
        except (ValueError, UnicodeError, RecursionError):
            raise ProviderBadResponse("Provider returned invalid JSON.") from None
