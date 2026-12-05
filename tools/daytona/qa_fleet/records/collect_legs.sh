#!/usr/bin/env bash
# collect_legs.sh — flatten what the fleet downloader leaves behind.
#
# `run_playtest.download` maps `/app/<relpath>` onto `<out>/<relpath>`, and the scenario's
# OUT_DIR is `/app/artifacts`, so a fleet leg arrives as `records/<leg>/artifacts/<beat>.mp4`.
# The INDEX quotes `records/<leg>/<beat>.mp4`, so this flattens one level — no renaming, no
# re-encoding, nothing dropped: it refuses to overwrite and reports every file it moves.
#
#   bash tools/daytona/qa_fleet/records/collect_legs.sh [ROOT]
set -uo pipefail
ROOT="${1:-playtests/round3/qa-fleet/records}"
moved=0; skipped=0
for adir in "$ROOT"/*/artifacts; do
  [ -d "$adir" ] || continue
  leg=$(dirname "$adir")
  for f in "$adir"/*; do
    [ -f "$f" ] || continue
    base=$(basename "$f")
    if [ -e "$leg/$base" ]; then
      echo "KEEP $leg/$base (already present) — leaving $f where it is"; skipped=$((skipped+1)); continue
    fi
    mv "$f" "$leg/$base" && moved=$((moved+1))
  done
  # frames/ dirs are not evidence and should never arrive; if they do, say so loudly
  if [ -d "$adir/frames" ]; then echo "NOTE $adir/frames exists ($(find "$adir/frames" -type f | wc -l) files) — driver was supposed to delete them"; fi
  rmdir "$adir" 2>/dev/null || { echo "LEFT $adir (not empty)"; continue; }
done
echo "collect_legs: moved=$moved kept=$skipped"
for leg in "$ROOT"/*/; do
  [ -d "$leg" ] || continue
  printf '%-46s mp4=%s sheet=%s still=%s telemetry=%s\n' "${leg#$ROOT/}" \
    "$(find "$leg" -maxdepth 1 -name '*.mp4' | wc -l)" \
    "$(find "$leg" -maxdepth 1 -name '*_sheet.jpg' | wc -l)" \
    "$(find "$leg" -maxdepth 1 -name '*_still.jpg' | wc -l)" \
    "$(find "$leg" -maxdepth 1 -name 'telemetry.json' | wc -l)"
done
