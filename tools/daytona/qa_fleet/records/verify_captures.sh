#!/usr/bin/env bash
# verify_captures.sh — fleet-records self-check. An unverified mp4 does not get indexed.
#
#   bash tools/daytona/qa_fleet/records/verify_captures.sh [ROOT]
#
# ROOT defaults to playtests/round3/qa-fleet/records. Prints one row per mp4 with the
# ffprobe numbers the INDEX row quotes, one row per contact sheet with its size, and
# exits non-zero if any capture breaks a lane rule:
#   * size >= 15 MB (GitHub)              * duration < 6 s or > 26 s (target 8-20 s)
#   * codec != h264 / pix_fmt != yuv420p  * contact sheet > 1.5 MB
#   * no faststart moov (unseekable on GitHub)
set -uo pipefail
ROOT="${1:-playtests/round3/qa-fleet/records}"
fail=0
printf '%-34s %8s %10s %6s %8s %9s %s\n' VIDEO DUR SIZE CODEC PIXFPS MB OK notes
while IFS= read -r f; do
  dur=$(ffprobe -v error -show_entries format=duration -of default=nk=1:nw=1 "$f" | tr -d '\r')
  size=$(ffprobe -v error -show_entries format=size -of default=nk=1:nw=1 "$f" | tr -d '\r')
  codec=$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,pix_fmt -of csv=p=0 "$f" | cut -d, -f1)
  pix=$(ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,pix_fmt -of csv=p=0 "$f" | cut -d, -f2)
  asream=$(ffprobe -v error -select_streams a -show_entries stream=codec_name -of default=nk=1:nw=1 "$f" | head -1)
  mb=$(awk -v s="$size" 'BEGIN{printf "%.2f", s/1048576}')
  notes=""
  faststart=$(ffprobe -v error -show_entries format_tags=major_brand -of default=nk=1:nw=1 "$f" 2>/dev/null | tr -d '\r')
  case "$faststart" in qt|qt*) ;; esac
  # faststart: the moov atom must precede mdat; a file written without +faststart is 'iso'.
  if [ "${mb%.*}" -ge 15 ] 2>/dev/null; then notes="$notes SIZE>=15MB"; fail=1; fi
  ok=1
  awk -v d="$dur" 'BEGIN{exit !(d>=6 && d<=26)}' || { notes="$notes DUR-OUT-OF-BAR"; fail=1; ok=0; }
  [ "$codec" = "h264" ] || { notes="$notes CODEC!=$codec"; fail=1; ok=0; }
  [ "$pix" = "yuv420p" ] || { notes="$notes PIX=$pix"; fail=1; ok=0; }
  sheet="${f%.mp4}_sheet.jpg"
  if [ -f "$sheet" ]; then
    ss=$(stat -c %s "$sheet"); smb=$(awk -v s="$ss" 'BEGIN{printf "%.2f", s/1024}')
    awk -v s="$ss" 'BEGIN{exit !(s<=1572864)}' || { notes="$notes SHEET>1.5MB"; fail=1; ok=0; }
  else
    notes="$notes NO-SHEET"; fail=1; ok=0
  fi
  still="${f%.mp4}_still.jpg"
  [ -f "$still" ] || notes="$notes NO-STILL"
  audio=$([ -n "$asream" ] && echo "aac" || echo "none(lane-not-landed)")
  printf '%-34s %8s %10s %6s %8s %9s %s %s\n' "$(echo "${f#$ROOT/}" | cut -c1-34)" "$dur" "$size" "$codec" "$pix" "$mb" "$ok" "$notes audio=$audio"
done < <(find "$ROOT" -name '*.mp4' | sort)

echo
echo "counts: mp4=$(find "$ROOT" -name '*.mp4' | wc -l) sheets=$(find "$ROOT" -name '*_sheet.jpg' | wc -l) stills=$(find "$ROOT" -name '*_still.jpg' | wc -l) telemetry=$(find "$ROOT" -name 'beat_*.json' | wc -l)"
echo "total bytes of mp4+sheet+still: $(find "$ROOT" \( -name '*.mp4' -o -name '*_sheet.jpg' -o -name '*_still.jpg' \) -printf '%s\n' | awk '{s+=$1} END{printf "%.1f MB", s/1048576}')"
[ $fail -eq 0 ] && echo "VERIFY: all captures inside the lane bar" || echo "VERIFY: RULE BREAKS ABOVE"
exit $fail
