#!/bin/sh
# Separate CAD-only environment; the normal analysis installation is untouched.
set -eu
cd "$(dirname "$0")"
if ! [ -x .venv-cad/bin/python ]; then python3 -m venv .venv-cad; fi
if ! .venv-cad/bin/python -c 'import OCP.gp,numpy' >/dev/null 2>&1; then
 .venv-cad/bin/python -m pip install -r connector/requirements.txt
fi
.venv-cad/bin/python -c 'import OCP.gp,numpy'
exec .venv-cad/bin/python server.py --cad-only "$@"
