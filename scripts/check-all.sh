#!/bin/bash
# הסבב המלא של התוכנה: דפדפן ויחידה במקביל, ואחריהם guided לבדו. דורש npm run build:single לפני כן.
# לא בונים ולא עורכים קוד בזמן הריצה. guided נכשל אם רצה לידו בדיקה אחרת. בדיקות היחידה בתהליך אחד: בשניים, ליד הדפדפן, tests/fly.test.ts חרגה ממגבלת 20 השניות
cd "$(dirname "$0")/.."; LOGS=${LOGS:-/tmp/k27-logs}; mkdir -p "$LOGS/shots"; export LC_ALL=C.UTF-8 K27_PY=${K27_PY:-$PWD/engine/.venv/bin/python}; export PY=$K27_PY
[ -f dist-single/index.html ] || { echo 'חסר dist-single: npm run build:single'; exit 1; }
(timeout 1700 node tests/e2e/run.mjs > $LOGS/e-run.log 2>&1; echo "run exit $?") &
(for t in levels build mark start shell-ui one-place; do OUT=$LOGS/shots timeout 400 node tests/e2e/$t.mjs > $LOGS/e-$t.log 2>&1; echo "$t exit $?"; done
 npx vitest run --exclude 'tests/sweep/*.test.ts' --maxWorkers=1 > $LOGS/unit.log 2>&1; echo "unit exit $?"; grep "Tests \|×\|FAIL" $LOGS/unit.log | head -20) &
wait; timeout 900 node tests/e2e/guided.mjs > $LOGS/e-guided.log 2>&1; echo "guided exit $?"
