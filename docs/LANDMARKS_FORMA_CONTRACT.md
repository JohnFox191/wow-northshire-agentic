# Landmarks-Forma Lane Contract (round 3)

Lane `world-landmarks-forma`. The L3 family workers build Forma `.glb` landmark/prop
families and fill their own placement table. This doc is the frozen contract — read it
before touching anything.

## File ownership (hard boundary — do not cross)

| path | owner |
|---|---|
| `src/world/landmarks/PropTable.ts`, `index.ts`, `src/main.ts` wiring | lane orchestrator — FROZEN, read-only for workers |
| `src/world/landmarks/AbbeyYard.ts` + `TrainingDummy.ts`, `public/models/landmarks/abbey-yard/` | forma-abbey-yard |
| `src/world/landmarks/Vineyards.ts`, `public/models/landmarks/vineyards/` | forma-vineyards |
| `src/world/landmarks/MineProps.ts`, `public/models/landmarks/mine/` | forma-mine-props |
| `src/world/landmarks/RoadMarkers.ts`, `public/models/landmarks/road/` | forma-road-markers |
| `docs/references/forma/src/landmarks/<family>/`, `docs/references/forma/renders/landmarks/<family>/` | per family (same worker) |
| `playtests/round3/world-landmarks-forma/<worker-name>/` | per worker |

Everything under `public/models/landmarks/**` belongs to this lane (the
art-forma-characters lane works outside `landmarks/`). Never edit another lane's
files listed in `docs/QA_ROUND3_FEEDBACK.md`.

## Asset contract (matches `src/models/README.md`)

- `forma eval --strict --scene --out <file>.glb --render <file>.png --view quad --size 512 <src>.forma`
  (binary `/usr/local/bin/forma`; language: `forma spec`; Z-up while modelling — glb
  exports Y-up; watertight `WT=ok NM=0` or it does not ship).
- Budget per model: **< 3000 drawn tris, < 150 KB, ≤ 8 materials** (merged per-material
  at load; SwiftShader is draw-bound). Use flat `mat()` colours from `src/data/palette.ts`
  hexes; emissive (>1.2 intensity) is preserved through the loader's merge bucketing.
- Datum: origin = footprint centre at GROUND level (exception: state your datum in the
  .forma header + a `yOff` on every row that needs it). Facing: front toward +Z (south)
  at rotY=0. Model 1 unit = 1 game metre.
- Sources `.forma` are committed next to the family so a re-cut is one command.

## Placement rules

- Fill only your family's `PROP_TABLE` in your own file. `y:'ground'` → `ctx.y`
  (terrain + abbey terrace built surface) — never guess float heights; the
  world-atmosphere lane audits floaters.
- Reusing a shipped asset (`mine_cart`, `timber_footbridge`, `defias_crate_cluster`,
  …) takes an `absUrl: '/models/<name>.glb'` row — do NOT copy the .glb into your dir.
- Tier policy: `'minimal'` reserved for hero/iconic rows; dressing rows `'low'`/`'full'`.
  This is the toggle that lets perf drop the packs — nothing may be tier-ungated.
- Check `src/world/FormaProps.ts` PROP_TABLE first: do not duplicate existing rows or
  their coordinates; stay clear of roads (`ROADS` in `src/data/layout.ts`), the river
  polyline (`RIVER_PATH`), and named landmark anchors so signs/fences sit BESIDE the
  road, not on it. Verify each position with a quick `ctx.y`/relief probe or in-game.
- Keep props OUT of the Abbey nave interior (`art-forma-characters` owns interiors).

## Training-dummy combat seam (forma-abbey-yard only)

The dummy is a real Mob record pushed into the live EnemySystem at runtime — all code
stays inside `TrainingDummy.ts`. Verified seam facts (2026-12-06):

1. Load your dummy `.glb` via `ModelLibrary.place(...)`, wrap as a `Rig`:
   `{ kind: 'human', root: obj as THREE.Group, body: <first Mesh>, height: 2.0 }`.
2. Build `stats: MobStats` = name `'Training Dummy'`, level 1, hp 42, `dmg:[0,0]`,
   `swingTime:999` (never swings), xp 0, speeds all 0, `aggro:0`, `assistRadius:0`,
   `leash:999`, aggression `'defensive'`, copper [0,0], `drops:[]`, kind `'humanoid'`.
   `def: SpawnDef` = `{ kind:'defias_thug', count:1, center, radius:0, respawn:12 }` —
   `defias_thug` is deliberate: NO quest counter tracks `kill:defias_thug` (quests track
   the bandana loot counter), so dummy kills cannot advance quests.
3. Full `Mob` record literal (see `Mob` in `src/entities/Enemy.ts` for every required
   field), `id` like `training_dummy_abbey_<n>`, `pos`/`home` = root position clone.
   `registerPickable(root, 'mob', id)` from `src/ui/Runtime.ts`; then
   `RT.enemy!.mobs.push(mob)` — click/Tab-target/auto-attack all work from there:
   swings deal damage through `EnemySystem.damage()` which already spawns the white
   combat floater and emits `combat.hit` (your wobble driver), death plays the collapse
   via `animateRig`, corpse vanishes after 25 s, respawn after `max(12, def.respawn)`.
4. Wobble: `bus.on('combat.hit', p => if p.target?.id === mob.id → impulse)`. Register a
   tiny `System` via `game.registerSystem(...)` (legal after start(): init runs
   immediately) and in `update()` decay-oscillate `root.rotation.z` around 0 — your
   system runs AFTER EnemySystem (registered later), so your rotation wins that frame.
   Skip entirely while `!mob.alive` (let the death collapse show).
5. Expected known warts (do not chase): `+0 XP` floater on dummy death; dummy may show
   on the minimap; `mob.aggro` fires silently. Never give it xp/drops.

## Evidence + verification (every worker)

- Forma 4-view render PNG per model (the `--render` output) committed under
  `docs/references/forma/renders/landmarks/<family>/`.
- Before/after 1280×720 screenshots of YOUR family's sightline in
  `playtests/round3/world-landmarks-forma/<worker-name>/` — drive headless Chromium
  (playwright-core at `/usr/local/lib/node_modules/playwright-core`, `/usr/bin/chromium`,
  flags: `--headless --use-angle=swiftshader --enable-unsafe-swiftshader`).
- Serve your OWN built dist: `npm run build`, `npx vite preview --port <port> --strictPort`,
  read the returned HTML, assert the `assets/index-*.js` name matches YOUR dist dir listing,
  then measure. Proven-free port only (`ss -ltn`), kill the server by PID when done.
  Ports: abbey-yard 8101, vineyards 8102, mine 8103, road 8104.
- Real gameplay smoke: `node tools/gameplay_smoke.cjs http://127.0.0.1:<port>/` green.
- Video (< 15 MB, `libx264 -crf 28 -pix_fmt yuv420p`) only where motion is the fix
  (dummy wobble/hit numbers = mandatory).
- `npx tsc --noEmit` and `npm run build` green in your worktree.
- Commit terse on your worktree branch; report `worker_done` with sha + falsifiable
  claims (exact command + expected output).
