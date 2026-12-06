#!/bin/bash
# loot3arm wave runner — launched fully detached (setsid+nohup) per rule 16
# (the host SIGKILLed plain foreground runners 3x this round; the runner is
# disposable, the in-sandbox detached scenarios are durable).
set -o pipefail
source /root/.daytona_env
export DAYTONA_API_KEY=$DAYTONA_KEY
WT=/root/orca/workspaces/wow-northshire-agentic/fps-loot3arm
cd "$WT" || exit 90
MATRIX="$1"; OUT="$2"; TAG="$3"; PAR="${4:-2}"; BUD="${5:-45m}"
echo "[$(date -u +%FT%TZ)] RUNNER start tag=$TAG pid=$$ matrix=$MATRIX par=$PAR budget=$BUD" \
  > "/tmp/opencode/loot3/${TAG}.log"
python3 tools/daytona/qa_fleet/qa_fleet.py --matrix "$MATRIX" --out "$OUT" \
    --budget "$BUD" --warm-snapshot auto --parallel "$PAR" \
    >> "/tmp/opencode/loot3/${TAG}.log" 2>&1
echo "[$(date -u +%FT%TZ)] RUNNER_EXIT=$? tag=$TAG" >> "/tmp/opencode/loot3/${TAG}.log"
