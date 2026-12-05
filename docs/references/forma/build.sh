#!/usr/bin/env bash
# Forma hero-prop build helper.
#   ./build.sh <name> [view] [size]
# Reads docs/references/forma/src/<name>.forma, writes public/models/<name>.glb
# + docs/references/forma/renders/<name>.png, prints tris / verts / KB budget.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"      # repo root
NAME="$1"; VIEW="${2:-quad}"; SIZE="${3:-512}"
SRC="$ROOT/docs/references/forma/src/$NAME.forma"
OUT="$ROOT/public/models/$NAME.glb"
PNG="$ROOT/docs/references/forma/renders/$NAME-$VIEW.png"
mkdir -p "$(dirname "$OUT")" "$(dirname "$PNG")"

forma eval --scene --strict --critique --out "$OUT" --render "$PNG" \
  --view "$VIEW" --size "$SIZE" "$SRC"
RC=$?
echo "forma exit=$RC"

python3 - "$OUT" <<'PY'
import sys, struct, json, os
p = sys.argv[1]
d = open(p, 'rb').read()
ln, ty = struct.unpack('<II', d[12:20])
j = json.loads(d[20:20 + ln])
tris = verts = mats = prims = 0
meshes = j.get('meshes', [])
mt = {}
for idx, m in enumerate(meshes):
    t = 0
    for pr in m['primitives']:
        prims += 1
        acc = j['accessors'][pr['indices']]
        t += acc['count'] // 3
        if 'POSITION' in pr['attributes']:
            verts += j['accessors'][pr['attributes']['POSITION']]['count']
    mt[idx] = t
    tris += t
    m['name'] = m.get('name', f'mesh{idx}')
mats = len(j.get('materials', []))
kb = os.path.getsize(p) / 1024.0
# drawn tris = every mesh instance actually referenced by a node (instancing shares geometry)
drawn = 0
nodes = j.get('nodes', [])
for n in nodes:
    if 'mesh' in n:
        drawn += mt.get(n['mesh'], 0)
drawn = max(drawn, tris)
print(f"{os.path.basename(p)}: {kb:.1f} KB  unique_tris={tris} drawn_tris={drawn} verts={verts}")
print(f"           prims={prims} meshes={len(meshes)} mats={mats} nodes={len(nodes)}")
print(f"budget: {'OK' if drawn < 3000 and kb < 150 else 'OVER'} (drawn tris<3000, <150KB)")
PY
