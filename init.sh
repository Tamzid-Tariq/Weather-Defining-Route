#!/usr/bin/env sh
# Run from a POSIX shell; no downloads of tools or changes to the machine PATH.
set -eu
cd "$(dirname "$0")"
exec "${PYTHON:-python}" backend/dev.py setup
