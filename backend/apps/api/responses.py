"""Encode analysis JSON inside the request budget rather than lazy DRF rendering."""

import time

from django.http import HttpResponse
from rest_framework.renderers import JSONRenderer

from apps.analysis.deadline import AnalysisDeadline
from apps.routing.tomtom import ProviderTimeout


def deadline_response(result: dict, limit: AnalysisDeadline) -> HttpResponse:
    limit.check()
    body = JSONRenderer().render(result)
    if time.monotonic() >= limit.expires_at:
        raise ProviderTimeout()
    return HttpResponse(
        body, content_type="application/json", headers={"Cache-Control": "no-store"}
    )
