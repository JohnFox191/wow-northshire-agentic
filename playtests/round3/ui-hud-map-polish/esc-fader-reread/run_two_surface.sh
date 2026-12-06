#!/usr/bin/env bash
# Runner for tools/audio_two_surface.cjs with the lane's measurement hygiene:
# bind-probed free port, built==served==expected asserted BEFORE any measurement, server killed by
# the exact PID, and every number stamped with the host load it was taken under.
#
#   bash run_two_surface.sh <label> [EXPECT=index-XXXX.js]
#
# EXPECT is not decoration. A labelled artifact ("after-fix") is a claim about a SOURCE tree, and a
# port answering with a bundle proves only that something is being served. On this fix a control
# script restored the wrong source, built a pre-fix tree, and this same runner happily measured it
# under the `after-fix` label — the numbers were real and the label was a lie. With EXPECT set, the
# run refuses to produce an artifact whose label its own bundle cannot support.
set -uo pipefail
R="${REPO:-$(git -C "$(dirname "$0")/../../.." rev-parse --show-toplevel)}"
cd "$R"
LABEL="${1:?label required}"
EXPECT="${2#EXPECT=}"
OUT="playtests/round3/ui-hud-map-polish/esc-fader-reread/$LABEL"
mkdir -p "$OUT"

PORT=$(python3 -c "
import socket
for p in range(4740,4790):
    s=socket.socket()
    try:
        s.bind(('127.0.0.1',p)); s.close(); print(p); break
    except OSError: pass
")
[ -n "$PORT" ] || { echo "no free port in 4740-4789"; exit 7; }
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory dist >/tmp/opencode/httpd_$LABEL.log 2>&1 &
SRV=$!
trap 'kill '"$SRV"' 2>/dev/null' EXIT
sleep 1

BUILT=$(ls dist/assets | grep -o 'index-[A-Za-z0-9_-]*\.js' | head -1)
SERVED=$(curl -s "http://127.0.0.1:$PORT/" | grep -o 'assets/index-[A-Za-z0-9_-]*\.js')
echo "STAMP label=$LABEL built=$BUILT served=${SERVED#assets/} loadavg=$(cut -d' ' -f1-3 /proc/loadavg)"
[ "$SERVED" = "assets/$BUILT" ] || { echo "REFUSING TO MEASURE: served=$SERVED built=$BUILT"; exit 6; }
if [ -n "$EXPECT" ] && [ "$EXPECT" != "auto" ]; then
  [ "$BUILT" = "$EXPECT" ] || { echo "REFUSING TO MEASURE: label '$LABEL' claims $EXPECT but dist holds $BUILT"; exit 6; }
fi

node tools/audio_two_surface.cjs "http://127.0.0.1:$PORT/" "$OUT" > "/tmp/opencode/two_surface_$LABEL.out" 2>&1
CODE=$?
echo "exit=$CODE"
grep -E '"escFaderShows"|"engineLevelNow"|"expectPct"|"chipMovedLevelBy"|"label"|"ok"|"faderShowedPct"|\[two-surface\]' \
  "/tmp/opencode/two_surface_$LABEL.out" | head -24
cp "/tmp/opencode/two_surface_$LABEL.out" "$OUT/${LABEL}.json"
echo "loadavg after: $(cut -d' ' -f1-3 /proc/loadavg)"
exit $CODE
