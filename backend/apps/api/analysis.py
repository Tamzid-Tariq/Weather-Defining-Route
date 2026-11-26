"""The complete JSON analysis boundary; incremental preview remains compatible."""

import time
from datetime import UTC, datetime

from apps.analysis import complete as orchestration
from apps.analysis.complete import complete_analysis
from apps.analysis.deadline import AnalysisDeadline
from apps.analysis.providers import providers
from apps.api.preview import PreviewThrottle, ProviderView, error
from apps.api.responses import deadline_response
from apps.api.trip import TripSerializer
from apps.geo.corridor import UnsupportedGeometry


class RouteAnalysisView(ProviderView):
    throttle_classes = [PreviewThrottle]

    @staticmethod
    def now() -> datetime:
        return datetime.now(UTC)

    def handle_exception(self, exc):
        if isinstance(exc, UnsupportedGeometry):
            return error(
                "UNSUPPORTED_GEOMETRY",
                "This route exceeds the supported corridor projection extent.",
                422,
            )
        return super().handle_exception(exc)

    def post(self, request):
        started = time.monotonic()
        now = self.now()
        if request.query_params:
            return error(
                "VALIDATION_ERROR", "Analysis does not accept query parameters.", 400
            )
        serializer = TripSerializer(data=request.data, context={"now": now})
        if not serializer.is_valid():
            return error(
                "VALIDATION_ERROR", "Check the trip fields.", 400, serializer.errors
            )
        mode, _, routing = providers()
        result = complete_analysis(
            serializer.validated_data, routing, mode, now, started
        )
        result["request"] = serializer.data
        limit = AnalysisDeadline(
            started + (orchestration.live_budget().deadline_s if mode == "live" else 30)
        )
        return deadline_response(result, limit)
