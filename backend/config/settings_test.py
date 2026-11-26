"""Deterministic test configuration; this key is a synthetic test value."""

from .settings import *  # noqa: F403

SECRET_KEY = "synthetic-test-signing-value-never-use-in-production"
DEBUG = False
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]
