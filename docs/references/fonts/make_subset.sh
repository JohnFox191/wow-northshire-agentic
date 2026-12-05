#!/usr/bin/env bash
# =============================================================================
# make_subset.sh — reproducible HUD font subsetting for the WoW Northshire demo
#
# Classic WoW's UI font is FRIZ QUADRATA (proprietary, Blizzard-licensed).
# We DO NOT ship or touch it. Every font below is SIL OPEN FONT LICENSE 1.1
# (see originals/OFL-*.txt). OFL requires the license text to travel with any
# redistribution, so keep originals/OFL-*.txt in the repo (and next to the
# woff2s if you ever ship them standalone).
#
# Source of truth for the TTFs: the google/fonts GitHub repo, /ofl/** tree
# (these are the same binaries served by fonts.googleapis.com).
#
# What it does:
#   1. pins variable-font weight instances with fontTools.varLib.instancer
#   2. subsets to the exact HUD character set with pyftsubset
#   3. emits WOFF2 (brotli) directly next to this script
#
# Requirements: python3 + `pip install fonttools brotli`
#   (verified with fonttools 4.69.1, brotli 1.2.1, 2026-12-05)
#
# Usage:  ./make_subset.sh            # rebuild every subset
#         SIZE_LIMIT_KB=40 ./make_subset.sh   # override the size gate
# =============================================================================
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC="$HERE/originals"
OUT="$HERE"
BUILD="$(mktemp -d)"
trap 'rm -rf "$BUILD"' EXIT

PY="${PYTHON:-python3}"
SIZE_LIMIT_KB="${SIZE_LIMIT_KB:-40}"

# --- HUD character set -------------------------------------------------------
# Full printable ASCII (A-Za-z0-9 + space + ! " # $ % & ' ( ) * + , - . / : ;
# < = > ? @ [ \ ] ^ _ ` { | } ~) plus the typographic extras the quest log /
# chat / tooltips actually use: nbsp, © ® ° · × en/em dash, curly quotes,
# bullet, ellipsis, ™.
UNICODES="U+0020-007E,U+00A0,U+00A9,U+00AE,U+00B0,U+00B7,U+00D7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2022,U+2026,U+2122"

# Reduced "reading text only" set for the heavy parchment-flavor face (IM Fell
# English's ink-splat outlines are expensive: full ASCII would blow the 40 KB
# budget). Letters, digits and prose punctuation — no @ # $ / _ { } code-ish
# glyphs, because IM Fell is never used for chat or slash commands.
UNICODES_BODY="U+0020-0029,U+002C-003B,U+003F,U+0041-005A,U+0061-007A,U+00A0,U+00B0,U+00B7,U+2013,U+2014,U+2018,U+2019,U+201C,U+201D,U+2022,U+2026"

# License + family attribution travels inside the binary (OFL courtesy):
# 0=license 1=family 2=subfamily 3=unique 4=full 5=version 6=PS 13=license desc 14=license URL
NAME_IDS="0,1,2,3,4,5,6,13,14"

# Webfont: TrueType hinting is useless in browsers and MedievalSharp/IM Fell
# carry fat LTSH/VDMX/hdmx/gasp tables — drop them everywhere.
DROP_TABLES="LTSH,VDMX,hdmx,gasp,DSIG"

subset() { # subset <in.ttf> <out.woff2> <wght|-> <features> <unicodes> <max_kb> <family> <subfamily> <psSuffix> <source note>
  local src="$1" out="$2" wght="$3" feats="$4" uni="${5:-$UNICODES}" maxkb="${6:-$SIZE_LIMIT_KB}"
  local family="$7" subfam="$8" pssuf="$9" note="${10}" base tmp
  base="$(basename "$out")"
  tmp="$BUILD/${base%.woff2}.instance.ttf"
  if [ "$wght" != "-" ]; then
    "$PY" -m fontTools.varLib.instancer "$src" "wght=$wght" -o "$tmp" >/dev/null
  else
    cp "$src" "$tmp"
  fi
  "$PY" -m fontTools.subset "$tmp" \
    --output-file="$OUT/$out" \
    --flavor=woff2 \
    --unicodes="$uni" \
    --ignore-missing-unicodes \
    --layout-features="$feats" \
    --name-IDs="$NAME_IDS" \
    --no-hinting \
    --drop-tables+="$DROP_TABLES" >/dev/null
  local kb
  kb=$(( $(stat -c%s "$OUT/$out") / 1024 ))
  "$PY" "$HERE/rename_derivative.py" "$OUT/$out" "$family" "$subfam" "${family}${pssuf}" "$note" >/dev/null
  printf '%-36s %6d KB  %-28s (limit %s KB)\n' "$out" "$kb" "'$family $subfam'" "$maxkb"
  if [ "$kb" -gt "$maxkb" ]; then
    echo "!! $out exceeds ${maxkb} KB" >&2; exit 1
  fi
}

[ -d "$SRC" ] || { echo "missing $SRC — re-download from github.com/google/fonts (see NOTES_FONTS.md)" >&2; exit 1; }

# --------------------------------------------------------------- display ---
# Family names below are OUR OWN (OFL §RFN compliance — see rename_derivative.py).
#   Cinzel      → "Northshire Display"   (inscriptional Roman caps, FRIZ stand-in)
#   MedievalSharp → "Northshire Uncial"  (its RFNs "MedievalSharp"/"NovaRound" must not be reused)
#   Grenze Gotisch → "Northshire Gothic" (optional decorative)
# 600 = zone labels/headers; 700 = window titles/level-up banner.
subset "$SRC/Cinzel[wght].ttf"          cinzel-subset.woff2          600 "kern,mark,ccmp,locl" "$UNICODES" 25 \
  "Northshire Display" "SemiBold" "-SemiBold" "derived from Cinzel wght=600 (OFL, (c) 2020 The Cinzel Project Authors)"
subset "$SRC/Cinzel[wght].ttf"          cinzel-heavy-subset.woff2    700 "kern,mark,ccmp,locl" "$UNICODES" 25 \
  "Northshire Display" "Bold" "-Bold" "derived from Cinzel wght=700 (OFL, (c) 2020 The Cinzel Project Authors)"
subset "$SRC/MedievalSharp.ttf"         medievalsharp-subset.woff2   -   "" "$UNICODES" 20 \
  "Northshire Uncial" "Regular" "-Regular" "derived from MedievalSharp (OFL, (c) 2011 wmk69; RFNs MedievalSharp/NovaRound not reused)"
subset "$SRC/GrenzeGotisch[wght].ttf"   grenze-gotisch-subset.woff2  700 "kern,mark,ccmp,tnum,lnum" "$UNICODES" 40 \
  "Northshire Gothic" "Bold" "-Bold" "derived from Grenze Gotisch wght=700 (OFL, (c) 2020 The Grenze Gotisch Project Authors)"

# ------------------------------------------------------------------- body ---
# EB Garamond → "Northshire Text": default figures are LINING + TABULAR (480
# units — stable XP counters); smcp/c2sc kept for small-caps headers.
subset "$SRC/EBGaramond[wght].ttf"      eb-garamond-subset.woff2     400 "kern,mark,ccmp,liga,calt,smcp,c2sc,pcap,tnum,lnum" "$UNICODES" 30 \
  "Northshire Text" "Regular" "-Regular" "derived from EB Garamond wght=400 (OFL, (c) 2017 The EB Garamond Project Authors)"
subset "$SRC/EBGaramond[wght].ttf"      eb-garamond-600-subset.woff2 600 "kern,mark,ccmp,liga,calt,smcp,c2sc,pcap,tnum,lnum" "$UNICODES" 30 \
  "Northshire Text" "SemiBold" "-SemiBold" "derived from EB Garamond wght=600 (OFL, (c) 2017 The EB Garamond Project Authors)"
# IM Fell English → "Northshire Parchment" (RFN "IM FELL English" not reused).
# 17th-c. press look for parchment quest text; ink-splat texture hurts
# legibility below ~13px, so it is flavour-only and uses a reduced charset.
subset "$SRC/IMFellEnglish-Regular.ttf" imfell-subset.woff2          -   "liga" "$UNICODES_BODY" 40 \
  "Northshire Parchment" "Regular" "-Regular" "derived from IM FELL English Roman (OFL, (c) 2007 Igino Marini; RFN not reused)"
subset "$SRC/IMFellEnglish-Italic.ttf"  imfell-italic-subset.woff2   -   "liga" "$UNICODES_BODY" 40 \
  "Northshire Parchment" "Italic" "-Italic" "derived from IM FELL English Italic (OFL, (c) 2007 Igino Marini; RFN not reused)"

echo "--- verify ---"
for f in "$OUT"/*-subset.woff2; do
  "$PY" - "$f" <<'PYEOF'
import sys
from fontTools.ttLib import TTFont
p = sys.argv[1]
f = TTFont(p)
cmap = f.getBestCmap()
need = {ord(c) for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 :,.'!?-()/\""}
missing = need - set(cmap.keys())
fam = f["name"].getDebugName(1) or "?"
sub = f["name"].getDebugName(2) or "?"
cr = (f["name"].getDebugName(0) or "?").splitlines()[0][:46]
print(f"{p.split('/')[-1]:36s} '{fam} {sub}' glyphs={f['maxp'].numGlyphs:4d} cmap={len(cmap):4d} "
      f"missing={sorted(missing) or 'none'} | © {cr}…")
PYEOF
done
echo "OK — subsets written to $OUT"
