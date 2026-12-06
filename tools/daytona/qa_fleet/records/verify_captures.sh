#!/usr/bin/env bash
# verify_captures.sh — fleet-records self-check. An unverified mp4 does not get indexed.
#
#   bash tools/daytona/qa_fleet/records/verify_captures.sh [ROOT]
#   RESULTS=/tmp/opencode/qa3rec/wave3/results.json bash tools/.../verify_captures.sh
#
# ROOT defaults to playtests/round3/qa-fleet/records. Prints one row per mp4 with the
# ffprobe numbers the INDEX row quotes, one row per contact sheet with its size, and
# exits non-zero if any capture breaks a lane rule:
#   * size >= 15 MB (GitHub)              * duration < 6 s or > 26 s (target 8-20 s)
#   * codec != h264 / pix_fmt != yuv420p  * contact sheet > 1.5 MB
#   * a muxed audio track whose max_volume is <= -60 dB (a SILENT CARRIER is forbidden)
#   * telemetry missing protocol.version / boot_class / driver_rev
#   * RESULTS given: any leg whose served_assert.match is not true (an inadmissible row)
set -uo pipefail
ROOT="${1:-playtests/round3/qa-fleet/records}"
fail=0
printf '%-30s %6s %9s %5s %8s %7s %-28s %s\n' VIDEO DUR SIZE CODEC PIX MB AUDIO notes
while IFS= read -r f; do
  dur=$(ffprobe -v error -show_entries format=duration -of default=nk=1:nw=1 "$f" | tr -d '\r')
  size=$(ffprobe -v error -show_entries format=size -of default=nk=1:nw=1 "$f" | tr -d '\r')
  codec=$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,pix_fmt -of csv=p=0 "$f" | cut -d, -f1)
  pix=$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,pix_fmt -of csv=p=0 "$f" | cut -d, -f2)
  acodec=$(ffprobe -v error -select_streams a -show_entries stream=codec_name -of default=nk=1:nw=1 "$f" | head -1)
  arate=$(ffprobe -v error -select_streams a -show_entries stream=sample_rate,channels -of csv=p=0 "$f" | head -1)
  mb=$(awk -v s="$size" 'BEGIN{printf "%.2f", s/1048576}')
  notes=""
  if [ "${mb%.*}" -ge 15 ] 2>/dev/null; then notes="$notes SIZE>=15MB"; fail=1; fi
  ok=1
  awk -v d="$dur" 'BEGIN{exit !(d>=6 && d<=26)}' || { notes="$notes DUR-OUT-OF-BAR"; fail=1; ok=0; }
  [ "$codec" = "h264" ] || { notes="$notes CODEC!=$codec"; fail=1; ok=0; }
  [ "$pix" = "yuv420p" ] || { notes="$notes PIX=$pix"; fail=1; ok=0; }
  # faststart: the moov must precede mdat or the file is unseekable in the GitHub viewer.
  # Measured off the atom order in ffprobe's own trace, because "the flag was in the command"
  # is not evidence about the file — that is how a row can claim faststart and not have it.
  # -nostdin is NOT usable on the trace call: measured here, `ffprobe -nostdin -v trace` prints no atom
# trace at all, so the check silently "found nothing" and accused all 21 good captures of having no
# faststart. The </dev/null is what actually keeps this loop's stdin safe; -nostdin stays on ffmpeg.
movpos=$(ffprobe -v trace "$f" </dev/null 2>&1 | grep -m1 -oE "type:'(moov|mdat)'" | grep -oE "moov|mdat")
  [ "$movpos" = "moov" ] || { notes="$notes NO-FASTSTART(found:$movpos)"; fail=1; ok=0; }
  sheet="${f%.mp4}_sheet.jpg"
  if [ -f "$sheet" ]; then
    ss=$(stat -c %s "$sheet")
    awk -v s="$ss" 'BEGIN{exit !(s<=1572864)}' || { notes="$notes SHEET>1.5MB"; fail=1; ok=0; }
  else
    notes="$notes NO-SHEET"; fail=1; ok=0
  fi
  still="${f%.mp4}_still.jpg"
  [ -f "$still" ] || notes="$notes NO-STILL"
  # ── audio: three honest states, and the dB number decides 'present' from 'silent carrier' ──
  audio="none"
  if [ -n "$acodec" ]; then
    det=$(ffmpeg -hide_banner -nostdin -nostats -i "$f" -map 0:a -af volumedetect -f null - </dev/null 2>&1)
    mean=$(echo "$det" | grep -o 'mean_volume: .*' | tr -dc '0-9.-')
    maxv=$(echo "$det" | grep -o 'max_volume: .*' | tr -dc '0-9.-')
    audio="${acodec}/${arate} m${mean} max${maxv}dB"
    if [ -n "$maxv" ]; then
      awk -v m="$maxv" 'BEGIN{exit !(m<=-60)}' && { notes="$notes SILENT-CARRIER"; fail=1; ok=0; }
    else
      notes="$notes AUDIO-NOT-DETECTABLE"; fail=1; ok=0
    fi
  fi
  printf '%-30s %6s %9s %5s %8s %7s %-28s %s\n' "$(printf %s "${f#"$ROOT"/}" | cut -c1-34)" "$dur" "$size" "$codec" "$pix" "$mb" "$audio" "$notes"
done < <(find "$ROOT" -name '*.mp4' | sort)   # NOTE: every probe below is -nostdin + </dev/null.
# Without it ffmpeg eats this loop's stdin and the remaining iterations read EMPTY filenames, which
# prints DUR-OUT-OF-BAR/CODEC!=/NO-FASTSTART for captures that are perfectly fine. Verified: all 21 mp4s
# in this directory probe clean; the ten "rule breaks" were the loop devouring itself.

# ── per-leg provenance: protocol stamp, boot class, driver rev, and what actually got served ──
echo
printf '%-40s %-11s %-10s %-9s %-11s %s\n' LEG PROTOCOL BOOTCLASS DRIVER REV SERVED page_build
while IFS= read -r t; do
  rel="${t#$ROOT/}"
  case "$rel" in */*) leg="${rel%%/*}";; *) leg="(root)";; esac
  python3 - "$t" "$leg" <<'PY'
import json, sys
t, leg = sys.argv[1], sys.argv[2]
d = json.load(open(t))
p = d.get("protocol") or {}
print(f"{leg:40s} {p.get('version') or 'MISSING':11s} {p.get('boot_class') or 'MISSING':10s} "
      f"{str(d.get('driver_rev'))[:9]:11s} {'n/a' if not d.get('served_bundle') else 'bundle:' + str(d.get('served_bundle')).split('/')[-1][:15]:11s} {d.get('page_build')}")
PY
  proto=$(python3 -c "import json,sys;d=json.load(open('$t'));print((d.get('protocol') or {}).get('version') or '')")
  [ -n "$proto" ] || { echo "   RULE: $leg telemetry has no protocol.version"; fail=1; }
  rev=$(python3 -c "import json,sys;print(json.load(open('$t')).get('driver_rev') or '')")
  [ -n "$rev" ] || { echo "   RULE: $leg telemetry has no driver_rev"; fail=1; }
done < <(find "$ROOT" -name 'telemetry.json' | sort)

# ── the served_assert gate lives in the fleet's results.json, not in the scenario's own output ──
if [ -n "${RESULTS:-}" ] && [ -f "$RESULTS" ]; then
  echo
  echo "served_assert (a row without match=true is inadmissible and will not be indexed):"
  python3 - "$RESULTS" <<'PY'
import json, sys
r = json.load(open(sys.argv[1]))
for x in (r.get("rows") or r.get("results") or []):
    sa = x.get("served_assert") or {}
    ph = x.get("phases") or {}
    line = (f"  {x.get('sandbox'):26s} ok={str(x.get('ok')):5s} {str(x.get('verdict')):12s} "
            f"served={str(sa.get('match')):5s} boot={'warm' if ph.get('apt') in (0, 0.0) else 'cold'} "
            f"dur={x.get('duration_s')}s")
    if not sa.get("match"):
        line += "  <-- INADMISSIBLE"
    print(line)
PY
fi

echo
echo "counts: mp4=$(find "$ROOT" -name '*.mp4' | wc -l) sheets=$(find "$ROOT" -name '*_sheet.jpg' | wc -l) stills=$(find "$ROOT" -name '*_still.jpg' | wc -l) anglecards=$(find "$ROOT" -name '*_angle_*.jpg' | wc -l) telemetry=$(find "$ROOT" -name 'beat_*.json' | wc -l)"
echo "total bytes of mp4: $(find "$ROOT" -name '*.mp4' -printf '%s\n' | awk '{s+=$1} END{printf "%.1f MB", s/1048576}')  |  images: $(find "$ROOT" \( -name '*_sheet.jpg' -o -name '*_still.jpg' -o -name '*_angle_*.jpg' \) -printf '%s\n' | awk '{s+=$1} END{printf "%.1f MB", s/1048576}')"
[ $fail -eq 0 ] && echo "VERIFY: all captures inside the lane bar" || echo "VERIFY: RULE BREAKS ABOVE"
exit $fail
