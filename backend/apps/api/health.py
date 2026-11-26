"""Process readiness only: no database or external-provider checks."""

from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView


class HealthView(APIView):
    def get(self, request: Request) -> Response:
        return Response({"status": "ok"})
