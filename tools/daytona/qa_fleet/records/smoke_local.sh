#!/usr/bin/env bash
# smoke_local.sh — prove the capture instrument works on BOTH sides of a before/after pair on the
# HOST, before a single Daytona sandbox is spent on it.
#
#   bash tools/daytona/qa_fleet/records/smoke_local.sh [BEFORE_DIST] [AFTER_DIST] [BEAT]
#
# Defaults: the 0bb2929 dist (bug live) and the 16bbb15 dist (fix + audio lane) built under
# /tmp/opencode/recbuild, beat `defias`. Each dist is served on its own port (never 4173/4175,
# which other lanes hold) and the SAME driver films both.
#
# Why this exists: the first cloud wave for the Defias pair failed on all three legs because
# `ctx.d.frame` was referenced but never defined — a bug that costs ~350 MB of upload and a
# sandbox lifetime to discover in Daytona and about twenty seconds to discover here. The second
# revision failed because the colour census counted the mounted Forma hood's OWN red (the hood is
# authored from 0xa83232, the same hex as the bandana) and reported double headwear on the build
# where the bandana had been deleted. Both were caught by running the beat twice locally.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
REC="$HERE/rec_capture.cjs"
BEFORE_DIST="${1:-/tmp/opencode/recbuild/main0b/dist}"
AFTER_DIST="${2:-/tmp/opencode/recbuild/maintip/dist}"
BEAT="${3:-defias}"
PORT_B="${PORT_B:-4614}"; PORT_A="${PORT_A:-4613}"
OUT_B="${OUT_B:-/tmp/opencode/qa3before}"; OUT_A="${OUT_A:-/tmp/opencode/qa3after}"

serve() { # serve <port> <dist-dir> <label>
  # An earlier version of this helper trusted THE PORT: "if something answers on 4613, reuse it".
  # That is the instrument asserting its own authorship instead of its effect — a leftover server
  # from a previous smoke would silently supply a different BUILD, and the run would still print a
  # clean table about the wrong artifact. So the served bundle is now compared with the dist we
  # meant to serve, and a mismatch is fatal rather than a footnote.
  local want
  want=$(grep -o 'index-[A-Za-z0-9_-]*\.js' "$2/index.html" 2>/dev/null | head -1)
  [ -n "$want" ] || { echo "FATAL: no built bundle in $2/index.html (run npm run build there)"; exit 2; }
  if ! curl -s -o /dev/null "http://127.0.0.1:$1/"; then
    ( cd "$2" && setsid python3 -m http.server "$1" >/tmp/opencode/qa3_serve_$1.log 2>&1 & )
    sleep 2
  fi
  local got
  got=$(curl -s "http://127.0.0.1:$1/" | grep -o 'index-[A-Za-z0-9_-]*\.js' | head -1)
  if [ "$got" != "$want" ]; then
    echo "FATAL: port $1 serves ${got:-nothing} but $3 ($2) is $want — refusing to measure a build by trusting a port"
    exit 2
  fi
  echo "port $1 OK: serves $want ($3)"
}

run() { # run <out> <url> <label>
  rm -rf "$1"
  REC_BEATS="$BEAT" REC_DRIVER_SHA="${REC_DRIVER_SHA:-local-smoke}" REC_LABEL="$3" \
    timeout 900 node "$REC" "$2" "$1" >"$1.out" 2>"$1.err"
  echo "exit=$? $1"
}

serve "$PORT_A" "$AFTER_DIST" "AFTER $BEAT"
serve "$PORT_B" "$BEFORE_DIST" "BEFORE $BEAT"

[ "$OUT_A" = "$OUT_B" ] && { echo "OUT_A and OUT_B must differ"; exit 2; }

run "$OUT_A" "http://127.0.0.1:$PORT_A/" "LOCAL smoke AFTER (expect the defect measure to be CLEAN)"
run "$OUT_B" "http://127.0.0.1:$PORT_B/" "LOCAL smoke BEFORE (expect the defect measure to be POSITIVE)"

for d in "$OUT_A" "$OUT_B"; do
  echo "======== $d"
  python3 - "$d" "$BEAT" <<'PY'
import json, os, sys
d, beat = sys.argv[1], sys.argv[2]
tp = os.path.join(d, 'telemetry.json')
if not os.path.isfile(tp):
    print('  NO TELEMETRY — see', d + '.err'); raise SystemExit
t = json.load(open(tp)); b = (t.get('beats') or {}).get(beat) or {}; n = b.get('notes') or {}
print('  build', t.get('page_build'), 'driver_rev', t.get('driver_rev'), 'ok', b.get('ok'), 'err', str(b.get('error'))[:140])
print('  encode', json.dumps((b.get('encode') or {}).get('attempts'))[:220])
print('  verify', json.dumps(b.get('verify')))
print('  audio:', b.get('audio'))
enc = (b.get('encode') or {})
print('  audio_capture', json.dumps(b.get('audio_capture'))[:420])
print('  sheet/still/zoom', (b.get('sheet') or {}).get('ok'), (b.get('still') or {}).get('ok'), (b.get('zoom') or {}).get('ok'),
      '| angle cards', len(((b.get('angle_cards') or {}).get('cards') or [])))
if beat == 'defias':
    print('  double_headwear any', n.get('double_headwear_in_any_sample'), 'every', n.get('double_headwear_in_every_sample'))
    print('  BODY red vertexes body/head/crown:', n.get('bandana_vertexes_on_body'), n.get('bandana_vertexes_head_window'), n.get('bandana_vertexes_crown_band'))
    print('  positive control (body verts in window):', n.get('positive_control_body_vertexes_in_window'))
    print('  HOOD red (context, must NOT be counted):', n.get('hood_red_vertexes_context'))
    print('  hood child:', n.get('hood_child_present'), n.get('hood_child_names'))
    print('  per triple:', json.dumps(n.get('matched_vertexes_per_expected_triple')))
PY
done
echo "PASS looks like: AFTER clean, BEFORE positive, both with verify.codec h264 + yuv420p + a size under 15 MB."
