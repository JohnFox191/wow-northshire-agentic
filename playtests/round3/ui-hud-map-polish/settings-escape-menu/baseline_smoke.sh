#!/usr/bin/env bash
# Greybox BASELINE CONTROL for the Esc/options window, committed so the claim is re-runnable.
#
# What it proves (README §"Baseline control, measured not argued"): the run-A FAIL set is the
# UNCHANGED build's FAIL set. Stash src/ui/settings.ts, rebuild the same worktree as the greybox,
# serve on a bind-probed free port, run the shipped smoke with the same flags, restore + rebuild.
# Recorded result on the greybox (bundle `index-CpoJcJtn.js`): 79/87 ADMISSIBLE · 1 UNMEASURABLE ·
# 0 console errors, with the identical 8 loot/GAME-KEY1/B14 rows failing. Full transcript, next to
# this file: `smoke_baseline_greybox_index-CpoJcJtn.smoke-log.txt`.
#
# Written in `/tmp/opencode/baseline_smoke.sh` by the settings worker at `l3-settings-escape-menu`;
# committed here with two deliberate changes, both about reproducibility rather than style:
#   1. it no longer hard-codes that lane's worktree — REPO defaults to the checkout this script
#      lives in, so a reviewer in their own checkout measures the tree they are reviewing;
#   2. the smoke transcript is written as `*.smoke-log.txt`, not `*.log`. Register rule 8245030:
#      the original wrote `/tmp/opencode/smoke_base.log`, and `.gitignore` line 5 (`*.log`) is why
#      the transcript of this very control was not in the repo for anyone to check.
#
# Usage (from any checkout of this repo, on a host that can run the game):
#   REPO=/path/to/repo OUT="$(dirname "$0")" bash playtests/.../settings-escape-menu/baseline_smoke.sh
# Destructive by design: it stashes and pops src/ui/settings.ts in REPO. Run it in a clean tree.
set -euo pipefail

R="${REPO:-$(git -C "$(dirname "$0")/../../../.." rev-parse --show-toplevel)}"
OUT="${OUT:-$R/playtests/round3/ui-hud-map-polish/settings-escape-menu}"
mkdir -p "$OUT"
cd "$R"

git stash push -- src/ui/settings.ts
trap 'git stash pop && npm run build >/tmp/opencode/rebuild_final.log 2>&1 && echo "RESTORED+REBUILT $(ls dist/assets | grep -o "index-[A-Za-z0-9_-]*\.js")"' EXIT

npm run build >/tmp/opencode/build_base.log 2>&1
BASE=$(ls dist/assets | grep -o 'index-[A-Za-z0-9_-]*\.js')
echo "BASELINE_BUNDLE=$BASE"

# free-port probe: no `ss` in this container, so Python socket.bind is the honest check
PORT=$(python3 -c "
import socket
for p in range(4690,4700):
    s=socket.socket()
    try:
        s.bind(('127.0.0.1',p)); s.close(); print(p); break
    except OSError: pass
")
echo "BASE_PORT=$PORT"
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory dist >/tmp/opencode/httpd_base.log 2>&1 &
SRV=$!
sleep 1

# provenance BEFORE measuring: the bundle the port answers with must be the greybox we just built
SERVED=$(curl -s "http://127.0.0.1:$PORT/" | grep -o "assets/index-[A-Za-z0-9_-]*\.js")
echo "served=$SERVED"
[ "$SERVED" = "assets/$BASE" ] || { echo "REFUSING TO MEASURE: served=$SERVED built=$BASE"; exit 6; }

set +e
node tools/gameplay_smoke.cjs "http://127.0.0.1:$PORT/" > "$OUT/smoke_baseline_$BASE.smoke-log.txt" 2>&1
echo "BASE_SMOKE_EXIT=$?" | tee -a "$OUT/smoke_baseline_$BASE.smoke-log.txt"
kill "$SRV" 2>/dev/null || true
echo "server killed $SRV"
tail -5 "$OUT/smoke_baseline_$BASE.smoke-log.txt"
