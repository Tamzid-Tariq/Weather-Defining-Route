"""Owner-approved loopback development exception; never valid under WSGI hosting."""

import os
import sys


def local_live_enabled() -> bool:
    hosts = set(
        os.environ.get("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1").split(",")
    )
    return (
        os.environ.get("LOCAL_LIVE_APPROVED") == "1"
        and "runserver" in sys.argv
        and "127.0.0.1:8000" in sys.argv
        and hosts <= {"localhost", "127.0.0.1"}
    )
