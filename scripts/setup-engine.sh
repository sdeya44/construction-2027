#!/bin/bash
# סביבת Python למנוע. נשמרת ב-engine/.venv, שאינו במאגר
set -e; cd "$(dirname "$0")/../engine"
[ -f .venv/ok ] || { python3 -m venv .venv; .venv/bin/pip install -q -r requirements.txt; touch .venv/ok; }
.venv/bin/python -c "import openseespy.opensees, Pynite, eurocodepy; print('engine ok')"
