#!/usr/bin/env bash
# lane_evidence.sh — build THIS checkout, serve ONLY this checkout's dist on a port we prove we
# bound, and take the lane's evidence shots. The bundle-name assert lives inside the shot driver:
# it compares dist/index.html against the served HTML, so a peer's server on a lucky port can
# never be mistaken for our artifact.
#   usage: tools/forma/lane_evidence.sh <evidence-subdir> [port] [--video]
set -uo pipefail
cd "$(dirname "$0")/../.." || exit 1
SUB="${1:-before}"; PORT="${2:-4611}"; shift 2 2>/dev/null || true
EXTRA="$*"
OUT="playtests/round3/art-forma-characters/$SUB"
mkdir -p "$OUT"

npm run build > /tmp/opencode/forma-lane/build.log 2>&1 || { echo "BUILD FAILED"; tail -30 /tmp/opencode/forma-lane/build.log; exit 1; }

LOG=/tmp/opencode/forma-lane/serve.log
python3 tools/forma/serve_dist.py dist "$PORT" > /tmp/opencode/forma-lane/port.txt 2>"$LOG" &
SRV=$!
sleep 1.2
P=$(cat /tmp/opencode/forma-lane/port.txt 2>/dev/null | tr -d '[:space:]')
if [ -z "$P" ]; then echo "SERVE FAILED (port $PORT busy?)"; cat "$LOG"; exit 1; fi
echo "serving own dist on $P"

node tools/forma/lane_art_shots.cjs "http://127.0.0.1:$P/" "$OUT" $EXTRA
RC=$?
kill $SRV 2>/dev/null
cp /tmp/opencode/forma-lane/build.log "$OUT/build.log" 2>/dev/null
exit $RC
