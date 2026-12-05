#!/usr/bin/env bash
set -euo pipefail
# Run Round-1 Daytona fleet against frozen origin/main source.
# Usage: tools/qa/run_round1_fleet.sh [matrix] [out_dir] [parallel] [budget]
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
MATRIX="${1:-$ROOT/tools/daytona/matrix/round1_full.yaml}"
OUT="${2:-/tmp/opencode/qa-daytona/fleet-round1-full}"
PARALLEL="${3:-10}"
BUDGET="${4:-35m}"
SRC="/tmp/opencode/qa-daytona/src"
SNAPSHOT="${WARM_SNAPSHOT:-wow-pt-warm-08007833a9}"

source /root/.daytona_env
export DAYTONA_API_KEY="${DAYTONA_API_KEY:-$DAYTONA_KEY}"

mkdir -p /tmp/opencode/qa-daytona/ledger "$OUT"
echo "[run] freezing origin/main source..."
git -C "$ROOT" fetch origin main
rm -rf "$SRC" && mkdir -p "$SRC"
git -C "$ROOT" archive origin/main -- index.html package.json package-lock.json src tsconfig.json vite.config.ts | tar -x -C "$SRC"
echo "[run] src=$(git -C "$ROOT" rev-parse --short origin/main)" | tee "$OUT/source.txt"

echo "[run] preflight: existing sandboxes"
python3 - <<'PY'
from daytona import Daytona
c=Daytona(); res=c.v0.list(); items=res.items if hasattr(res,'items') else list(res)
for s in items: print('  LIVE', getattr(s,'name',None), str(getattr(s,'state',None)))
PY

echo "[run] launching fleet matrix=$MATRIX out=$OUT parallel=$PARALLEL budget=$BUDGET"
python3 "$ROOT/tools/daytona/fleet.py" \
  --matrix "$MATRIX" --src "$SRC" --out "$OUT" \
  --warm-snapshot "$SNAPSHOT" --budget "$BUDGET" --parallel "$PARALLEL" \
  2> "$OUT/fleet.stderr" | tee "$OUT/fleet.stdout.json"

echo "[run] teardown verification"
python3 "$ROOT/tools/qa/sandbox_ledger.py" "$OUT/results.json" | tee "$OUT/ledger.json"

python3 - <<PY
import json,glob
d=json.load(open('$OUT/results.json'))
t=d.get('teardown',{})
print('verified=',t.get('verified'),'ours_alive=',t.get('ours_alive'),'other_alive=',t.get('other_alive'))
print('n_ok=',d.get('n_ok'),'n_failed=',d.get('n_failed'),'wall_s=',d.get('wall_s'))
PY
