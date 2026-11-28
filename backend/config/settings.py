"""Stateless API settings. The owner supplies secrets through the environment."""

import os

from django.core.exceptions import ValidationError
from django.core.validators import validate_domain_name

from config.environment import load_environment

load_environment()

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "")
DEBUG = os.environ.get("DJANGO_DEBUG", "0") == "1"
ALLOWED_HOSTS = [
    host.strip()
    for host in os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    if host.strip()
]

if os.environ.get("VERCEL") == "1":
    DEBUG = False
    # Vercel injects hostnames, not URL patterns. Never allow every *.vercel.app.
    for name in ("VERCEL_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
        host = os.environ.get(name, "")
        try:
            validate_domain_name(host)
        except ValidationError:
            continue
        if host not in ALLOWED_HOSTS:
            ALLOWED_HOSTS.append(host)

INSTALLED_APPS = ["rest_framework"]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

# There are no models, sessions, user accounts, or trip persistence in v1.
DATABASES = {}
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "request-throttles",
    },
    "provider_limits": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "provider-daily-reservations",
        "OPTIONS": {"MAX_ENTRIES": 32},
    },
    "weather": {
        "BACKEND": "django.core.cache.backends.locmem.LocMemCache",
        "LOCATION": "normalized-open-meteo-forecasts",
        "TIMEOUT": 1800,
        "OPTIONS": {"MAX_ENTRIES": 1200},
    },
}
USE_TZ = True
TIME_ZONE = "UTC"
LANGUAGE_CODE = "en-us"
APPEND_SLASH = False
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "UNAUTHENTICATED_USER": None,
}

SECURE_CONTENT_TYPE_NOSNIFF = True
X_FRAME_OPTIONS = "DENY"

LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {"safe_server": {"()": "config.logging.SafeServerLog"}},
    "handlers": {
        "safe_console": {"class": "logging.StreamHandler", "filters": ["safe_server"]}
    },
    "loggers": {
        "django.server": {
            "handlers": ["safe_console"],
            "level": "INFO",
            "propagate": False,
        }
    },
}
