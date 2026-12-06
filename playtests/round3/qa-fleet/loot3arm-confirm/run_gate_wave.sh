#!/bin/bash
# loot3arm-confirm wave runner — launched fully detached (setsid+nohup) per fleet rule 16
# (plain foreground runners get SIGKILLed on this host; the runner is disposable, the
# in-sandbox detached scenarios + downloaded artifacts are the unit of durability).
# Runner code = /tmp/opencode/gateconf/daytona — a SCRATCH COPY of tools/daytona with the
# two conflict-marker regions in run_playtest.py (committed into main by 9c9fc0d) resolved
# to the HEAD side; shared tools/ under the worktree are not this worker's to edit.
set -o pipefail
source /root/.daytona_env
export DAYTONA_API_KEY=$DAYTONA_KEY
RUN=/tmp/opencode/gateconf/daytona
cd "$RUN" || exit 90
MATRIX="$1"; OUT="$2"; TAG="$3"; PAR="${4:-3}"; BUD="${5:-45m}"
python3 qa_fleet/preflight.py --owner l2gate --want "$PAR" || { echo "PREFLIGHT_BLOCKED tag=$TAG"; exit 2; }
echo "[$(date -u +%FT%TZ)] RUNNER start tag=$TAG pid=$$ matrix=$MATRIX par=$PAR budget=$BUD" \
  > "/tmp/opencode/gateconf/${TAG}.log"
python3 qa_fleet/qa_fleet.py --matrix "$MATRIX" --out "$OUT" \
    --budget "$BUD" --warm-snapshot auto --parallel "$PAR" \
    >> "/tmp/opencode/gateconf/${TAG}.log" 2>&1
echo "[$(date -u +%FT%TZ)] RUNNER_EXIT=$? tag=$TAG" >> "/tmp/opencode/gateconf/${TAG}.log"
