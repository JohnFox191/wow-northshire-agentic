#!/usr/bin/env bash
# harvest.sh — copy the wave artifacts from /tmp scratch into the repo tree, renaming to
# the committed contract. Refuses to harvest a leg whose served_assert.match is not true
# (rule 3: a row without served-bundle proof is inadmissible, so it never enters the pair).
set -uo pipefail
REPO=/root/orca/workspaces/wow-northshire-agentic/final-capture
W=/tmp/opencode/finalcap
D=$REPO/playtests/round3/final-capture
RES=$W/waveout/results.json
[ -f "$RES" ] || { echo "no results.json yet"; exit 2; }

for arm in before after; do
  legsha=$([ "$arm" = before ] && echo f181f65 || echo 9c9fc0d)
  sa=$(jq -r --arg arm "$arm" '.results[] | select((.sandbox // "" | test($arm)) and .build_sha != null) | .served_assert.match' "$RES" 2>/dev/null | head -1)
  bsha=$(jq -r --arg arm "$arm" '.results[] | select((.sandbox // "" | test($arm)) and .build_sha != null) | .build_sha' "$RES" 2>/dev/null | head -1)
  outdir=$W/wave/$arm/artifacts
  [ -f "$outdir/telemetry.json" ] || { echo "MISSING $outdir/telemetry.json"; continue; }
  if [ "$sa" != "true" ]; then
    echo "REFUSE $arm: served_assert.match=$sa (inadmissible row — not harvested)"
    continue
  fi
  if [ -n "$bsha" ] && [ "$bsha" != "null" ] && [ "${bsha:0:7}" != "$legsha" ]; then
    echo "REFUSE $arm: results.build_sha=$bsha != pinned $legsha (identity drift — not harvested)"
    continue
  fi
  cp "$outdir/telemetry.json" "$D/telemetry/${arm}_telemetry.json"
  cp "$outdir/${arm}.mp4" "$D/${arm}.mp4"
  cp "$outdir"/still_*_"$arm".jpg "$D/stills/" 2>/dev/null
  echo "HARVESTED $arm (served_assert match=true)"
done
# fps row + pose frame (after leg only)
cp "$W/wave/after/artifacts/fps_row.json" "$D/fps/after_fps_row.json" 2>/dev/null && echo "fps row in"
for f in "$W"/wave/after/fps_pose_*.jpg; do [ -f "$f" ] && cp "$f" "$D/fps/"; done
# the wave's pipeline proof (served_assert rows, sandbox names, budgets, teardown) —
# the falsifiable re-print reads through this file.
cp "$RES" "$D/telemetry/wave_results.json"
echo HARVEST_DONE
