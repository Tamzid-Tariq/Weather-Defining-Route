from rest_framework.response import Response
from rest_framework.views import APIView

from apps.risk.rules import rules_metadata


class RiskRulesView(APIView):
    def get(self, request):
        return Response(rules_metadata())
