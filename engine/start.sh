#!/bin/sh
set -e
cd "$(dirname "$0")"
if [ ! -f .venv/ok ]; then python3 -m venv .venv; .venv/bin/pip install -r requirements.txt; touch .venv/ok; fi
exec .venv/bin/python server.py "$@"
