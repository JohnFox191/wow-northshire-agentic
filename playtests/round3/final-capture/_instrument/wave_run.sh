#!/usr/bin/env bash
# wave_run.sh — the final-capture Daytona wave as a MANAGED background job (rule 16).
# Sequence: fetch tip -> render matrix (driver rev + tip stamps computed NOW) ->
# preflight (owner finalcap, want 2, BEFORE any create) -> qa_fleet parallel 2,
# warm-snapshot auto. Sandboxes are ledger-owned; the pipeline's finally deletes them;
# this wave never touches a sandbox it did not create.
set -uo pipefail
REPO=/root/orca/workspaces/wow-northshire-agentic/final-capture
cd "$REPO"
source /root/.daytona_env
export DAYTONA_API_KEY=$DAYTONA_KEY

git fetch origin -q || echo "[wave] fetch failed — rendering with last-known origin/main (stamped, dated)"

echo "[wave] rendering matrix (driver rev + tip computed at launch)"
python3 /tmp/opencode/finalcap/gen_matrix.py || exit 2

echo "[wave] preflight (owner=finalcap, want=2)"
python3 tools/daytona/qa_fleet/preflight.py --owner finalcap --want 2 > /tmp/opencode/finalcap/preflight.json || { echo "[wave] PREFLIGHT BLOCKED (exit 2 = over cap)"; cat /tmp/opencode/finalcap/preflight.json; exit 2; }
jq -c '{ok, projected, cap, by_owner}' /tmp/opencode/finalcap/preflight.json

echo "[wave] launching qa_fleet.py (parallel 2, warm auto, budget 45m)"
python3 tools/daytona/qa_fleet/qa_fleet.py \
  --matrix /tmp/opencode/finalcap/matrix_wave.json \
  --out /tmp/opencode/finalcap/waveout \
  --warm-snapshot auto --parallel 2 --budget 45m
echo "[wave] qa_fleet exit=$? (results.json at /tmp/opencode/finalcap/waveout/results.json)"
