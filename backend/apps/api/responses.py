"""Encode analysis JSON inside the request budget rather than lazy DRF rendering."""

import os
import time

from django.http import HttpResponse
from rest_framework.renderers import JSONRenderer

from apps.analysis.deadline import AnalysisDeadline
from apps.routing.tomtom import HostedResponseTooLarge, ProviderTimeout

HOSTED_MAX_RESPONSE_BYTES = 4_000_000


def deadline_response(result: dict, limit: AnalysisDeadline) -> HttpResponse:
    limit.check()
    body = JSONRenderer().render(result)
    if os.environ.get("VERCEL") == "1" and len(body) > HOSTED_MAX_RESPONSE_BYTES:
        raise HostedResponseTooLarge("Analysis exceeds the hosted response limit.")
    if time.monotonic() >= limit.expires_at:
        raise ProviderTimeout()
    return HttpResponse(
        body, content_type="application/json", headers={"Cache-Control": "no-store"}
    )
