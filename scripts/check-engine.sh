#!/bin/bash
# כל מחלקות הבדיקה של המנוע, שתיים במקביל. היומנים ב-LOGS
cd "$(dirname "$0")/../engine"; LOGS=${LOGS:-/tmp/k27-logs}; mkdir -p "$LOGS"; export LOGS OMP_NUM_THREADS=1 PY=${K27_PY:-$PWD/.venv/bin/python}
grep -oP '^class \K\w+(?=\(.*TestCase)' tests/test_engine.py | xargs -P2 -I{} sh -c '
  timeout 900 $PY -m unittest tests.test_engine.{} > $LOGS/py-{}.log 2>&1; echo {} $? $(grep -E "^(FAIL:|ERROR:|Ran)" $LOGS/py-{}.log | tr "\n" " ")'
for t in tests/test_*.py; do n=$(basename $t .py); [ $n = test_engine ] && continue; timeout 900 $PY -m unittest tests.$n > $LOGS/py-$n.log 2>&1; echo $n $?; done
