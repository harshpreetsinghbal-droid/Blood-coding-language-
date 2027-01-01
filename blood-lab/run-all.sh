#!/bin/sh
# Run every Blood lab task and the package check.
set -eu
cd "$(dirname "$0")"
fail=0
for f in 0*.blood 1*.blood; do
    printf '%-28s' "$f"
    if node run.mjs "$f" > /tmp/blood-lab-out 2>&1; then
        tail -1 /tmp/blood-lab-out
    else
        tail -1 /tmp/blood-lab-out
        fail=1
    fi
done
printf '%-28s' "pkg-demo (check)"
if node check.mjs pkg-demo/src > /tmp/blood-lab-out 2>&1; then
    tail -1 /tmp/blood-lab-out
else
    tail -1 /tmp/blood-lab-out
    fail=1
fi
exit "$fail"
