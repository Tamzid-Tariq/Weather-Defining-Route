"""Only implemented API endpoints are registered."""

from django.urls import path

from apps.api.health import HealthView

urlpatterns = [path("api/v1/health", HealthView.as_view(), name="health")]
