# L3 SPEC — forma-vineyards (lane world-landmarks-forma, round 3)

You are ONE worker inside lane `world-landmarks-forma`. READ FIRST (in your worktree):
`docs/LANDMARKS_FORMA_CONTRACT.md` (frozen ownership + asset + placement + dummy-seam
contract) and `src/world/landmarks/PropTable.ts` (shared placement engine, FROZEN —
never edit it). Base = lane branch `world-landmarks-forma` @ your worktree HEAD.
Run `npm ci`. `npx tsc --noEmit` and `npm run build` stay green. Do NOT spawn sub-workers.

## Deliverables (only inside YOUR owned paths)

Owned: `src/world/landmarks/Vineyards.ts` · `public/models/landmarks/vineyards/*.glb` ·
`docs/references/forma/src/landmarks/vineyards/**` · `docs/references/forma/renders/landmarks/vineyards/**` ·
`tools/daytona/scenarios/landmarks_vineyards.cjs` · `playtests/round3/world-landmarks-forma/vineyards/**`.
Everything else is READ-ONLY.

### 1. Forma assets (binary `/usr/local/bin/forma`; `forma spec` = language ref)
- `grape_arbor` — a 6-8 m vine arbor: posts + top rail + 2-3 rope-vine strands with
  leaf-cluster boxes + grape bunches (stylized; fits the procedural 5-row field idiom),
- `wine_press` — timber beam press with stone trough, screw stub, juice barrel,
- `harvest_barrels` — barrel + crate cluster (stencilled vintagero mark), pair-placeable,
- `defias_raid_camp` — red-banner camp frame: 2 red Defias banners on spears, tipped crate,
  campfire ring with charred logs (no NPCs — the mob spawns are other lanes'),
- `garrick_shack` — Garrick Padfoot's vineyard SHACK: small timber/daub hut, slanted roof,
  crooked door facing west (toward the vineyard road), red lantern by the door (emissive),
  datum at door-side footprint centre, front faces +Z. NPC itself is another lane's —
  structure only, model the door as open/dark.
Same pipeline/budget as contract: `--strict` watertight, <3000 drawn tris, <150 KB,
≤8 materials, commit `.forma` sources + quad PNGs.

### 2. Placement (fill `PROP_TABLE` in Vineyards.ts)
Anchors (src/data/layout.ts): `LANDMARKS.vineyard (78,52)` — 5 procedural trellis rows + barn,
rows run PARALLEL to the vineyard road (read `src/world/Vineyard.ts` for row spacing/orientation
so your arbors EXTEND the field, never intersect the procedural rows or the barn);
`LANDMARKS.garrickShack (112,60)` (Defias pack already sits ~(-6.5,+4.5) from it — form
`src/world/FormaProps.ts`; do not overlap; keep clear of the `defias_thug`/`garrick_padfoot`
spawn centres in `src/data/spawns.ts`); vineyard road spline (50,44)→(112,60) — stay off the
lane. wine_press + harvest_barrels beside the barn; defias_raid_camp between vineyard and
shack on a dry knoll. ALL rows `y:'ground'` (ctx.y); probe heights for each chosen point
(a 60-line node probe against `HeightField` in `src/world/Terrain.ts` via a tsx-free copy,
or in-scene check via the Daytona run). Zero floaters — world-atmosphere audits them.
Tiers: shack + 2 arbors 'low' at most; rest 'low'/'full'; nothing 'minimal' (this is
off-sight from the Abbey spawn sightline; keep the cheap tier cheap).

### 3. Evidence (Daytona — NOT local SwiftShader)
`source /root/.daytona_env && DAYTONA_API_KEY=$DAYTONA_KEY python3 tools/daytona/run_playtest.py
--name l3-vineyards-<n> --src . --scenario script --script tools/daytona/scenarios/landmarks_vineyards.cjs
--out playtests/round3/world-landmarks-forma/vineyards --budget 25m`
Your scenario (`node scenario.cjs <URL> <OUT>`, prelude pattern from
`tools/daytona/scenarios/forma_props.cjs`: rAF-counted waits + bundle provenance assert, and
spawn `node /app/tools/gameplay_smoke.cjs <URL>` recording exit code — real gameplay smoke)
captures before/after 1280x720 pairs at `vineyards_field` and `garrick_shack` sightlines
(same pose, `?noland=1` vs not) and a 15 s `?tier=low` fps sample at the abbey plaza pose
(teleport (0,22)) proving no abbey regression (≥10 fps). Commit artifacts.

### 4. Report
Commit on your branch, push it, `worker_done` with branch + sha + models/tris/KB +
falsifiable claims (`npx tsc --noEmit` exit 0; `grep -c "minTier:" src/world/landmarks/Vineyards.ts`
≥ N; GLB byte sizes; Daytona summary `pass: true`).
