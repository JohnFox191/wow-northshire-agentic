#!/usr/bin/env bash
# smoke3.sh — FINAL driver rev, both arms, both PINNED dists, in parallel (host budget is
# ample; timings are wiring evidence only). before: 4713/f181f65; after: 4715/9c9fc0d.
set -uo pipefail
DIR=/tmp/opencode/finalcap
REC="$DIR/final_capture.cjs"
DRIVER_REV=$(sha256sum "$REC" | awk '{print substr($1,1,12)}')
echo "SMOKE3 driver_rev=$DRIVER_REV"
run() { # arm port sha outdir fps
  local arm=$1 port=$2 sha=$3 out=$4 fps=$5
  rm -rf "$out"; mkdir -p "$out"
  FC_ARM=$arm FC_EXPECT_SHA=$sha FC_FILMED_SHA=$sha FC_TIP_AT_CAPTURE=9c9fc0d \
  FC_DRIVER_REV=$DRIVER_REV FC_FPS=$fps FC_BOOT_CLASS=warm \
  FC_FRAME_ROOT=/tmp/opencode/finalcap/frames3_$arm \
    node "$REC" "http://127.0.0.1:$port/" "$out" > "$out/summary_line.json" 2>"$out/stderr.log"
  echo "ARM $arm exit=$?"
}
run before 4713 f181f65 "$DIR/smoke3_before" 0 &
run after  4715 9c9fc0d "$DIR/smoke3_after"  0 &
wait
echo "=== OK-TABLES (rev $DRIVER_REV) ==="
for o in "$DIR/smoke3_before" "$DIR/smoke3_after"; do
  echo "--- $o ---"
  jq -r '.video.step_ok_table[] | "\(.step)=\(.ok)"' "$o/telemetry.json" 2>/dev/null | paste -sd' ' -
  jq -r '.video.verify | "verify: dur=\(.duration_s) size=\(.size_bytes) faststart=\(.faststart) mean=\(.audio_mean_db)dB"' "$o/telemetry.json" 2>/dev/null
  jq -r '.video.notes.floaters | "floaters: layer=\(.layer_present) painted=\(.visible_on_camera) feel=\(.end_state.feel_present) popups=\(.end_state.popups)"' "$o/telemetry.json" 2>/dev/null
  jq -r '.video.steps[] | select(.step=="camp_kill") | .notes | "kill: ok=\(.ok) id=\(.target_id) dmg \(.damage_start)->\(.damage_end) tabs=\(.tab_presses) wall=\(.wall_s)"' "$o/telemetry.json" 2>/dev/null
  jq -r '.stills | to_entries[] | "still \(.key)=\(.value.ok)"' "$o/telemetry.json" 2>/dev/null | paste -sd' ' -
done
echo SMOKE3_DONE
