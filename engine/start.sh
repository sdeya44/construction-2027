#!/bin/sh
set -e
cd "$(dirname "$0")"
if [ ! -f .venv/ok ]; then python3 -m venv .venv; .venv/bin/pip install -r requirements.txt; touch .venv/ok; fi
if [ -f connector/requirements.txt ] && [ ! -f .venv/connector-ok ]; then .venv/bin/pip install -r connector/requirements.txt && touch .venv/connector-ok || echo "The connection generator was not installed. The rest of the program works without it."; fi
exec .venv/bin/python server.py "$@"
