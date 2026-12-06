#!/usr/bin/env bash
# build_pairs.sh — one 1280×720 before/after still PAIR per feature, both halves taken
# from the two encoded mp4s (never from a separate screenshot run), so the still pair and
# the motion cannot disagree.
#
#   bash tools/daytona/qa_fleet/records/build_pairs.sh [ROOT]
#
# ROOT defaults to playtests/round3/qa-fleet/records. Writes ROOT/pairs/<feature>_pair.jpg
# (640×360 before | 640×360 after, labelled), ≤1.5 MB, and prints what it built. A feature
# whose after leg has not landed gets a BEFORE-ONLY card (single frame + pending label) —
# that is a real result, not a missing one.
set -uo pipefail
ROOT="${1:-playtests/round3/qa-fleet/records}"
OUTD="$ROOT/pairs"
mkdir -p "$OUTD"
IM=$(command -v magick || command -v convert || true)

pair() {           # pair <feature-file-stem> <label> <before-leg-dir> <after-leg-dir-or '-'>
  local stem="$1" label="$2" before="$3" after="$4"
  local b="$ROOT/$before/${stem}_still.jpg"
  local a="$ROOT/$after/${stem}_still.jpg"
  local out="$OUTD/${stem}_${label}.jpg"
  if [ ! -f "$b" ]; then echo "SKIP $stem: no before still ($b)"; return 1; fi
  if [ "$after" != "-" ] && [ -f "$a" ]; then
    if [ -n "$IM" ]; then
      "$IM" "$b" -resize 640x360 -label "BEFORE  ${before}" "$a" -resize 640x360 -label "AFTER  ${after}" \
        +append -background '#111418' -fill '#f4ead6' -pointsize 15 "$out" 2>/dev/null \
      || "$IM" "$b" -resize 640x360 "$a" -resize 640x360 +append "$out"
    else
      ffmpeg -hide_banner -loglevel error -y -i "$b" -i "$a" -filter_complex \
        "[0:v]scale=640:360[l];[1:v]scale=640:360[r];[l][r]hstack=inputs=2" -frames:v 1 -q:v 3 "$out"
    fi
  else
    # BEFORE-ONLY card: the frame plus a caption line saying the after leg is pending
    if [ -n "$IM" ]; then
      "$IM" "$b" -resize 640x360 -background '#111418' -fill '#ffd97a' -gravity South \
        -pointsize 18 -size 640x40 -annotate +0+0 "AFTER LEG PENDING (no lane branch commits)" \
        -background '#111418' -splice 0x0 "$out" 2>/dev/null || cp "$b" "$out"
    else
      cp "$b" "$out"
    fi
  fi
  if [ -f "$out" ]; then
    sz=$(stat -c %s "$out"); awk -v s="$sz" 'BEGIN{exit !(s<=1572864)}' || "$IM" "$out" -quality 70 "$out" 2>/dev/null
    echo "PAIR $out ($(stat -c %s "$out") bytes)"
  else
    echo "FAIL $stem: montage produced nothing"
  fi
}

# feature-stem            backlog                    BEFORE leg dir          AFTER leg dir ('-' = none yet)
pair sign      "abbey-sign-slam"     before-cam      main-cam
pair parapet   "wall-walkway"        before-cam      main-cam
pair notice    "notice-routing"      before-cam      main-cam
pair mine      "echo-ridge-walk"     main-cam        mine-after
pair water     "river-waterfall-fc1326a-dated" main-visual atmo-after
pair water     "river-waterfall-tip"  main-visual    atmo-tip
pair silhouette "hero-silhouette-tip" main-visual    chars-tip
pair interior  "abbey-interior"       main-visual    interior-after
# §1's card is a REAL pair since 28ed5ab: both sides clicked a corpse_confirmed corpse. The old
# main-cam-only card paired a harness artifact (living-mob clicks) and would keep re-issuing it.
pair loot3     "b38-corpse-loot"      lootlane-before lootlane-after
pair quest     "l1-quest-flow"        main-visual    lootlane-after
# main-side P1 got its fix mid-round: the card is a genuine pair now (before 0bb2929, tip 16bbb15)
pair defias    "double-headwear-0bb2929-vs-tip-16bbb15" main-defias maintip-defias
