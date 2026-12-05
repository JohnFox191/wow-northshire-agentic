#!/usr/bin/env bash
# montage_2c.sh — before/after pair + contact sheet for the perf-2c ladder screenshots.
# usage: bash tools/perf/montage_2c.sh <shots_dir_with_a1_b1_prefixes> <out_dir>
set -euo pipefail
SRC="${1:?shots dir}"; OUT="${2:?out dir}"; mkdir -p "$OUT"
shopt -s nullglob
# one labelled montage per rung that has shots from at least one replica
for f in "$SRC"/*_R0.png "$SRC"/*_C_abbey.png "$SRC"/*_C_terrain.png "$SRC"/*_C_allbg.png; do
  [ -e "$f" ] || continue
  base=$(basename "$f" .png)                     # e.g. a1_R0
  rung=${base#*_}                                # R0
  parts=(); labels=()
  for g in "$SRC"/a1_"$rung".png "$SRC"/b1_"$rung".png; do
    [ -e "$g" ] || continue
    parts+=("$g"); labels+=("$(basename "$g" .png)")
  done
  [ ${#parts[@]} -ge 1 ] || continue
  convert -bordercolor '#222' -border 2 \
    $(printf -- '-label %s %s ' "${labels[@]}" "${parts[@]}") \
    +append "$OUT/montage_${rung}.png"
  echo "wrote $OUT/montage_${rung}.png from ${#parts[@]} replica(s)"
done
# one page for the report: baseline | abbey-only | terrain-only | all-background
convert "$OUT"/montage_R0.png "$OUT"/montage_C_abbey.png "$OUT"/montage_C_terrain.png "$OUT"/montage_C_allbg.png \
  -append -resize 1000x "$OUT/abbey_decomposition_pair.png" 2>/dev/null || \
  convert $(ls "$OUT"/montage_*.png | head -4) -append "$OUT/abbey_decomposition_pair.png"
ls -la "$OUT"
