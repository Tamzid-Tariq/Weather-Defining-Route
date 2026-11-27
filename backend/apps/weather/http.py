"""Fixed free endpoint, verified TLS, bounded response, timeout and total deadline."""

import http.client
import json
import os
import time
from datetime import datetime
from decimal import Decimal, InvalidOperation
from urllib.parse import urlencode

from apps.routing.tomtom import (
    ProviderBadResponse,
    ProviderQuotaExhausted,
    ProviderTimeout,
    ProviderUnavailable,
)
from config.provider_limits import configured_limit, reserve_daily


class WeatherHTTP:
    def get(self, params: tuple[tuple[str, str], ...], deadline: float) -> object:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise ProviderTimeout()
        if os.environ.get("PROVIDER_MODE") == "live":
            options = dict(params)
            try:
                count = len(options["latitude"].split(","))
                start = datetime.fromisoformat(options["start_hour"])
                end = datetime.fromisoformat(options["end_hour"])
                units = count * max(1, (end.date() - start.date()).days + 1)
            except (KeyError, ValueError):
                raise ProviderBadResponse("Invalid bounded weather request.") from None
            reserve_daily(
                "open-meteo", units, configured_limit("WEATHER_DAILY_UNIT_LIMIT", 5000)
            )
        connection = http.client.HTTPSConnection(
            "api.open-meteo.com", timeout=min(8, remaining)
        )
        try:
            connection.request(
                "GET",
                "/v1/forecast?" + urlencode(params),
                headers={"Accept": "application/json"},
            )
            network_socket = connection.sock
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise ProviderTimeout()
            if network_socket is not None:
                network_socket.settimeout(min(8, remaining))
            reply = connection.getresponse()
            if reply.status == 429:
                raise ProviderQuotaExhausted()
            if reply.status >= 500:
                raise ProviderUnavailable()
            if reply.status != 200:
                raise ProviderBadResponse("Forecast request was rejected.")
            chunks = []
            size = 0
            while True:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise ProviderTimeout()
                if network_socket is not None:
                    network_socket.settimeout(min(8, remaining))
                block = reply.read1(min(65536, 8 * 1024 * 1024 + 1 - size))
                if not block:
                    if getattr(reply, "length", None):
                        raise ProviderBadResponse("Forecast response was truncated.")
                    break
                chunks.append(block)
                size += len(block)
                if size > 8 * 1024 * 1024:
                    raise ProviderBadResponse(
                        "Forecast response exceeds the size limit."
                    )
            return json.loads(b"".join(chunks), parse_float=Decimal)
        except TimeoutError:
            raise ProviderTimeout() from None
        except (OSError, http.client.HTTPException):
            raise ProviderUnavailable() from None
        except (ValueError, UnicodeError, RecursionError, InvalidOperation):
            raise ProviderBadResponse("Invalid forecast JSON.") from None
        finally:
            connection.close()
