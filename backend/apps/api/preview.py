"""Thin JSON-only HTTP boundaries for places and the approved route-only preview."""

import logging
import os
import time
import traceback
from datetime import UTC, datetime
from uuid import uuid4

from rest_framework.parsers import JSONParser
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.analysis.assessment import assess_preview, live_budget
from apps.analysis.deadline import AnalysisDeadline
from apps.analysis.preview import preview_trip
from apps.analysis.providers import providers
from apps.api.responses import deadline_response
from apps.api.trip import TripSerializer
from apps.geo.geometry import TooManyCheckpoints
from apps.routing.http import routing_deadline
from apps.routing.tomtom import (
    HostedResponseTooLarge,
    ProviderAccessRejected,
    ProviderBadResponse,
    ProviderHTTPError,
    ProviderNotConfigured,
    ProviderQuotaExhausted,
    ProviderResponseTooLarge,
    ProviderTimeout,
    ProviderUnavailable,
)
from apps.weather.provider import WeatherBudgetExceeded
from config.local_live import local_live_enabled


class PreviewThrottle(AnonRateThrottle):
    rate = "3/min"
    scope = "preview"


class SearchThrottle(AnonRateThrottle):
    rate = "15/min"
    scope = "places"


def error(
    code: str, message: str, status: int, details: dict | None = None
) -> Response:
    envelope = {"code": code, "message": message}
    if details:
        envelope["fields"] = details
    return Response(
        {"error": envelope, "request_id": uuid4().hex},
        status=status,
        headers={"Cache-Control": "no-store"},
    )


class ProviderView(APIView):
    parser_classes = [JSONParser]
    provider_name = "ROUTING"

    def dispatch(self, request, *args, **kwargs):
        self._request_started = time.monotonic()
        return super().dispatch(request, *args, **kwargs)

    def provider_failure(self, exc: Exception) -> Response:
        response = error(
            f"{self.provider_name}_PROVIDER_ERROR",
            "Routing/search is unavailable. Please try again.",
            502,
        )
        category = "unavailable"
        for failure_type, code in (
            (HostedResponseTooLarge, "hosted_response_limit"),
            (ProviderResponseTooLarge, "provider_response_limit"),
            (ProviderAccessRejected, "access_rejected"),
            (ProviderHTTPError, "http_error"),
            (ProviderTimeout, "timeout"),
            (ProviderBadResponse, "invalid_response"),
        ):
            if isinstance(exc, failure_type):
                category = code
                break
        status = exc.status_code if isinstance(exc, ProviderHTTPError) else None
        safe_status = status if type(status) is int and 100 <= status <= 599 else "none"
        now = time.monotonic()
        elapsed_ms = max(
            0, round((now - getattr(self, "_request_started", now)) * 1000)
        )
        logging.getLogger(__name__).warning(
            "provider_request_failed request_id=%s provider=%s category=%s "
            "elapsed_ms=%s upstream_status=%s",
            response.data["request_id"],
            self.provider_name,
            category,
            elapsed_ms,
            safe_status,
        )
        return response

    def handle_exception(self, exc):
        if isinstance(exc, WeatherBudgetExceeded):
            return error(
                "WEATHER_BUDGET_EXCEEDED",
                "Choose a larger interval or shorter trip to fit the weather budget.",
                422,
            )
        if isinstance(exc, ProviderNotConfigured):
            return error(
                "LIVE_NOT_CONFIGURED", "Live routing/search setup is incomplete.", 503
            )
        if isinstance(exc, ProviderQuotaExhausted):
            response = error(
                f"{self.provider_name}_QUOTA_EXHAUSTED",
                "The free provider quota is unavailable. Try later.",
                503,
            )
            if exc.retry_after is not None:
                response["Retry-After"] = str(exc.retry_after)
            return response
        if isinstance(exc, (ProviderBadResponse, ProviderTimeout, ProviderUnavailable)):
            return self.provider_failure(exc)
        if isinstance(exc, TooManyCheckpoints):
            return error(
                "TOO_MANY_CHECKPOINTS",
                "Choose a larger interval or shorter trip (1,000 checkpoints maximum).",
                422,
            )
        try:
            response = super().handle_exception(exc)
        except Exception:
            logging.getLogger(__name__).error(
                "preview_request_failed type=%s frames=%s",
                type(exc).__name__,
                ">".join(
                    frame.name for frame in traceback.extract_tb(exc.__traceback__)
                ),
            )
            return error(
                "INTERNAL_ERROR",
                "The request could not be completed. Please try again.",
                500,
            )
        codes = {
            400: "VALIDATION_ERROR",
            405: "METHOD_NOT_ALLOWED",
            415: "UNSUPPORTED_MEDIA_TYPE",
            429: "RATE_LIMITED",
        }
        result = error(
            codes.get(response.status_code, "REQUEST_ERROR"),
            str(response.data.get("detail", "Request failed.")),
            response.status_code,
        )
        for name in ("Retry-After", "Allow"):
            if name in response.headers:
                result[name] = response.headers[name]
        return result


class PlacesView(ProviderView):
    throttle_classes = [SearchThrottle]
    provider_name = "GEOCODING"

    def get(self, request):
        query = request.query_params.get("q", "").strip()
        limit = request.query_params.get("limit", "5")
        if (
            set(request.query_params) - {"q", "limit"}
            or not 3 <= len(query) <= 200
            or limit not in {"1", "2", "3", "4", "5"}
            or any(
                len(request.query_params.getlist(k)) > 1 for k in request.query_params
            )
        ):
            return error(
                "VALIDATION_ERROR",
                "Use a query of 3–200 characters and a limit of 1–5.",
                400,
            )
        mode, geocoding, _ = providers()
        places = geocoding.search(query, int(limit))
        return Response(
            {
                "places": [
                    {"id": p.id, "label": p.label, "coordinates": list(p.coordinates)}
                    for p in places
                ]
            },
            headers={"X-Provider-Mode": mode, "Cache-Control": "no-store"},
        )


class RoutePreviewView(ProviderView):
    throttle_classes = [PreviewThrottle]

    @staticmethod
    def now() -> datetime:
        return datetime.now(UTC)

    def post(self, request):
        started = time.monotonic()
        assessment = request.query_params.get("assessment")
        if (
            set(request.query_params) - {"assessment"}
            or (assessment is not None and assessment != "weather")
            or len(request.query_params.getlist("assessment")) > 1
        ):
            return error(
                "VALIDATION_ERROR",
                "Use assessment=weather or omit it for a route-only preview.",
                400,
            )
        serializer = TripSerializer(data=request.data, context={"now": self.now()})
        if not serializer.is_valid():
            return error(
                "VALIDATION_ERROR", "Check the trip fields.", 400, serializer.errors
            )
        mode, _, routing = providers()
        seconds = (
            live_budget().deadline_s
            if assessment == "weather" and mode == "live"
            else 30
        )
        limit = AnalysisDeadline(started + seconds)
        limit.check_routing()
        canonical_offsets = {}
        with routing_deadline(limit.network_end):
            result = preview_trip(
                serializer.validated_data,
                routing,
                mode,
                canonical_offsets,
                check=limit.check_routing,
            )
        if assessment == "weather":
            result = assess_preview(
                result,
                serializer.validated_data,
                self.now(),
                started,
                canonical_offsets,
            )
        result["request"] = serializer.data
        if mode == "live":
            gates = set(
                os.environ.get("LIVE_GATES_APPROVED", "").replace(",", " ").split()
            )
            result["map_style"] = (
                "openfreemap"
                if local_live_enabled() or {"FT-4", "FT-5"} <= gates
                else "local"
            )
        return deadline_response(result, limit)
