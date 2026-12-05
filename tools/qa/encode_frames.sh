#!/usr/bin/env bash
# encode_frames.sh — turn a CDP screencast frame dump into a shippable hero clip.
# ─────────────────────────────────────────────────────────────────────────────
#   tools/qa/encode_frames.sh <frames_dir> <out_mp4> <out_contact_sheet>
#
# Reads <frames_dir>/frame_NNNN.jpg (the layout every tools/daytona/scenarios/
# video_*.cjs writes), encodes H.264 with crf 28 / yuv420p / +faststart, and
# builds a 12-tile contact sheet from evenly spaced frames. The mp4 is kept
# under 15 MB (GitHub's file cap): the crf is raised in steps until it fits and
# the sheet is re-compressed if it ever grows past 8 MB.
#
# Frame rate — the honest one matters, or playback is slow-mo:
#   FPS=8                use exactly this
#   TELEMETRY=<file>     read .fps_capture from a scenario's telemetry.json
#   otherwise            frames / wall span read from the JPEG mtimes, clamped 2–30
#
# Env overrides: FPS TELEMETRY CRF MAX_MB CAP_S TILE GEOM SHEET_N TITLE
# Exit: 0 when both artifacts exist and the mp4 is under the cap, else 1.
set -u

FRAMES_DIR="${1:-}"
OUT_MP4="${2:-}"
OUT_SHEET="${3:-}"
if [ -z "$FRAMES_DIR" ] || [ -z "$OUT_MP4" ] || [ -z "$OUT_SHEET" ]; then
  echo "usage: $0 <frames_dir> <out_mp4> <out_contact_sheet>" >&2
  echo "  env: FPS=8 TELEMETRY=telemetry.json CRF=28 MAX_MB=14 CAP_S=35 TILE=4x3 GEOM=320x180" >&2
  exit 2
fi

CRF="${CRF:-28}"
MAX_MB="${MAX_MB:-14}"
CAP_S="${CAP_S:-35}"
TILE="${TILE:-4x3}"
GEOM="${GEOM:-320x180}"
SHEET_N="${SHEET_N:-12}"
TITLE="${TITLE:-$(basename "$(dirname "$OUT_MP4")") — playtest frames}"
MAX_BYTES=$(awk -v m="$MAX_MB" 'BEGIN{printf "%d", m*1024*1024}')
CRF_USED="$CRF"

have() { command -v "$1" >/dev/null 2>&1; }

# ── collect frames ────────────────────────────────────────────────────────────
if [ ! -d "$FRAMES_DIR" ]; then echo "encode_frames: no such frames dir: $FRAMES_DIR" >&2; exit 1; fi
FRAME_COUNT=$(find "$FRAMES_DIR" -maxdepth 1 -name 'frame_[0-9]*.jpg' | wc -l | tr -d ' ')
if [ "${FRAME_COUNT:-0}" -lt 2 ]; then
  echo "encode_frames: only ${FRAME_COUNT:-0} frame(s) in $FRAMES_DIR — nothing to encode" >&2
  exit 1
fi
FIRST=$(find "$FRAMES_DIR" -maxdepth 1 -name 'frame_[0-9]*.jpg' | sort | head -1)
LAST=$(find "$FRAMES_DIR" -maxdepth 1 -name 'frame_[0-9]*.jpg' | sort | tail -1)
echo "encode_frames: $FRAME_COUNT frames ($FIRST … $LAST)" >&2

# ── pick the frame rate honestly ──────────────────────────────────────────────
FPS="${FPS:-}"
FPS_BASIS="env FPS"
if [ -z "$FPS" ] && [ -n "${TELEMETRY:-}" ] && [ -f "$TELEMETRY" ] && have jq; then
  FPS=$(jq -r '.fps_capture // empty' "$TELEMETRY" 2>/dev/null)
  [ -n "$FPS" ] && FPS_BASIS="telemetry .fps_capture"
fi
if [ -z "$FPS" ]; then
  # frames ÷ real wall span of the dump (mtime span; a rough but measured guess)
  T0=$(stat -c %Y "$FIRST" 2>/dev/null || echo 0)
  T1=$(stat -c %Y "$LAST" 2>/dev/null || echo 0)
  SPAN=$(( T1 - T0 ))
  if [ "$SPAN" -ge 2 ]; then
    FPS=$(awk -v n="$FRAME_COUNT" -v s="$SPAN" 'BEGIN{printf "%.1f", n/s}')
    FPS_BASIS="frame mtime span (${SPAN}s)"
  else
    FPS=8; FPS_BASIS="default 8 (span unreadable)"
  fi
fi
# clamp into a sane 2–30 band
FPS=$(awk -v f="$FPS" 'BEGIN{if(f<2)f=2; if(f>30)f=30; printf "%.1f", f}')
DUR=$(awk -v n="$FRAME_COUNT" -v f="$FPS" 'BEGIN{printf "%.1f", n/f}')
echo "encode_frames: fps=$FPS [$FPS_BASIS] → ~${DUR}s at -t ${CAP_S}s" >&2

mkdir -p "$(dirname "$OUT_MP4")" "$(dirname "$OUT_SHEET")"

# ── encode, raising crf until the file fits under MAX_MB ──────────────────────
if ! have ffmpeg; then
  echo "encode_frames: ffmpeg MISSING — frames left in place for a host encode" >&2
  exit 1
fi
OK_MP4=0
for C in "$CRF" $((CRF+3)) $((CRF+6)) $((CRF+9)); do
  rm -f "$OUT_MP4"
  if ! ffmpeg -hide_banner -loglevel error -y -framerate "$FPS" \
      -i "${FRAMES_DIR}/frame_%04d.jpg" \
      -c:v libx264 -preset veryfast -crf "$C" -pix_fmt yuv420p \
      -movflags +faststart -t "$CAP_S" "$OUT_MP4" >&2; then
    echo "encode_frames: ffmpeg failed at crf $C" >&2
    continue
  fi
  [ -f "$OUT_MP4" ] || continue
  BYTES=$(stat -c %s "$OUT_MP4" 2>/dev/null || wc -c < "$OUT_MP4")
  echo "encode_frames: crf $C → ${BYTES} bytes" >&2
  if [ "$BYTES" -lt "$MAX_BYTES" ]; then OK_MP4=1; CRF_USED="$C"; break; fi
  echo "encode_frames: over ${MAX_MB} MB, raising crf" >&2
  rm -f "$OUT_MP4"
done
if [ "$OK_MP4" -ne 1 ]; then echo "encode_frames: could not produce an mp4 under ${MAX_MB} MB" >&2; exit 1; fi
if have ffprobe; then
  PROBED=$(ffprobe -v error -show_entries format=duration,size -of default=nw=1:nk=1 "$OUT_MP4" 2>/dev/null | tr '\n' ' ')
  echo "encode_frames: ffprobe: ${PROBED}" >&2
fi

# ── contact sheet from SHEET_N evenly spaced frames ───────────────────────────
MONTAGE_BIN=""
for b in montage magick convert; do if have "$b"; then MONTAGE_BIN="$b"; break; fi; done
# Minimal images (node:22-bookworm, this sandbox) often ship ImageMagick WITHOUT a
# 'helvetica' alias, and then `-title …` aborts the whole montage. Pick a font that
# actually resolves, and keep a title-less fallback so the sheet is never lost.
FONT=""
for fb in "$MONTAGE_BIN" convert magick; do
  have "$fb" || continue
  FONT=$("$fb" -list font 2>/dev/null | awk '/^ *Font: /{print $2; exit}')
  [ -n "$FONT" ] && break
done
[ -n "$FONT" ] || FONT=$(fc-list 2>/dev/null | head -1 | sed 's/.*: //; s/:.*//' | xargs -r basename 2>/dev/null)
SHEET_OK=0
if [ -n "$MONTAGE_BIN" ]; then
  PICKS=$(mktemp "${TMPDIR:-/tmp}/qa_sheet_picks.XXXXXX")
  awk -v n="$FRAME_COUNT" -v k="$SHEET_N" 'BEGIN{ if (k>n) k=n; for (i=0;i<k;i++) printf "%d\n", int(i*(n-1)/(k-1>0?k-1:1))+1 }' > "$PICKS"
  FILES=""
  while read -r idx; do
    f=$(printf '%s/frame_%04d.jpg' "$FRAMES_DIR" "$idx")
    [ -f "$f" ] && FILES="$FILES \"$f\""
  done < "$PICKS"
  rm -f "$PICKS"
  if [ -n "$FILES" ]; then
    mkdir -p "$(dirname "$OUT_SHEET")"
    if [ "$MONTAGE_BIN" = "montage" ]; then HEAD="montage"
    elif [ "$MONTAGE_BIN" = "magick" ]; then HEAD="magick montage"
    else HEAD="convert"; fi
    BODY="-tile $TILE -geometry ${GEOM}+3+3 -background '#111418' -bordercolor '#2b2b2b' -border 1 -fill '#f4ead6'"
    TAIL="\"$OUT_SHEET\""
    TRIES=()
    [ -n "$FONT" ] && TRIES+=("$HEAD $FILES -font $FONT $BODY -title \"$TITLE\" $TAIL")
    TRIES+=("$HEAD $FILES $BODY -title \"$TITLE\" $TAIL")
    TRIES+=("$HEAD $FILES $BODY $TAIL")
    SHEET_TITLED=0
    for C in "${TRIES[@]}"; do
      rm -f "$OUT_SHEET"
      if eval "$C" >/dev/null 2>&1 && [ -s "$OUT_SHEET" ]; then SHEET_OK=1; case "$C" in *"-title "*) SHEET_TITLED=1 ;; esac; break; fi
      echo "encode_frames: sheet attempt failed (font/title) — retrying plainer" >&2
    done
    if [ "$SHEET_OK" -eq 1 ]; then
      SB=$(stat -c %s "$OUT_SHEET" 2>/dev/null || echo 0)
      if [ "$SB" -gt $((8*1024*1024)) ]; then
        IMBIN=""; for b in magick convert; do if have "$b"; then IMBIN="$b"; break; fi; done
        [ -n "$IMBIN" ] && "$IMBIN" "$OUT_SHEET" -quality 75 "$OUT_SHEET" >&2
      fi
      echo "encode_frames: contact sheet → $(stat -c %s "$OUT_SHEET" 2>/dev/null) bytes ($SHEET_N tiles, titled=$SHEET_TITLED, font=${FONT:-none})" >&2
    else
      echo "encode_frames: montage failed ($MONTAGE_BIN, all title variants)" >&2
    fi
  fi
else
  echo "encode_frames: ImageMagick MISSING — no contact sheet" >&2
fi

echo "encode_frames: mp4=$OUT_MP4 (${BYTES} bytes, crf ${CRF_USED}, ${FPS} fps) sheet_ok=$SHEET_OK" >&2
[ -s "$OUT_MP4" ] || exit 1
[ "$SHEET_OK" -eq 1 ] || exit 1
exit 0
