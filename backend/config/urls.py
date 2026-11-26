"""Only implemented API endpoints are registered."""

from django.urls import path

from apps.api.analysis import RouteAnalysisView
from apps.api.health import HealthView
from apps.api.preview import PlacesView, RoutePreviewView
from apps.api.risk_rules import RiskRulesView

urlpatterns = [
    path("api/v1/route-analyses", RouteAnalysisView.as_view()),
    path("api/v1/health", HealthView.as_view(), name="health"),
    path("api/v1/places", PlacesView.as_view(), name="places"),
    path("api/v1/risk-rules", RiskRulesView.as_view(), name="risk-rules"),
    path("api/v1/route-previews", RoutePreviewView.as_view(), name="route-preview"),
]
