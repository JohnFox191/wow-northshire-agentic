#!/usr/bin/env bash
# pair_cards.sh — one before/after montage per still pose, LABELLED with the bundle each
# side actually served (read from the committed telemetry, not remembered).
# Run from the repo root AFTER the leg artifacts are committed under playtests/round3/final-capture/.
set -uo pipefail
D=playtests/round3/final-capture
TB=$D/telemetry/before_telemetry.json
TA=$D/telemetry/after_telemetry.json
[ -f "$TB" ] && [ -f "$TA" ] || { echo "telemetry missing"; exit 2; }
command -v montage >/dev/null 2>&1 || { echo "ImageMagick montage required"; exit 2; }

BUNDLE_B=$(jq -r '.video.identity_assert.served_bundle' "$TB")
BUNDLE_A=$(jq -r '.video.identity_assert.served_bundle' "$TA")
SHA_B=$(jq -r '.filmed_sha' "$TB")
SHA_A=$(jq -r '.filmed_sha' "$TA")
[ -n "$BUNDLE_B" ] && [ "$BUNDLE_B" != null ] || { echo "before bundle name unreadable"; exit 2; }
[ -n "$BUNDLE_A" ] && [ "$BUNDLE_A" != null ] || { echo "after bundle name unreadable"; exit 2; }

for pose in palette_grass_sunlit azure_river abbey_exterior landmark_road_fingerpost camp_night; do
  before=$D/stills/still_${pose}_before.jpg
  after=$D/stills/still_${pose}_after.jpg
  out=$D/stills/${pose}_pair.jpg
  [ -f "$before" ] && [ -f "$after" ] || { echo "SKIP $pose (missing side)"; continue; }
  montage -font /usr/share/fonts/truetype/dejavu/DejaVuSans.ttf "$before" "$after" \
    -label "BEFORE ${SHA_B} ($BUNDLE_B)" \
    -label "AFTER ${SHA_A} ($BUNDLE_A)" \
    -tile 2x1 -geometry 640x360+4+4 -background '#111418' \
    -title "$pose — identical teleport+aim+hour args, cross-poll settle before frame" \
    "$out" && echo "PAIR $out ($(stat -c%s "$out") bytes)"
  # keep cards under GitHub comfort
  sz=$(stat -c%s "$out"); [ "$sz" -lt 1500000 ] || convert "$out" -quality 80 "$out"
done
echo PAIR_CARDS_DONE
