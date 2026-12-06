# forma-vineyards — Round 3 evidence (lane world-landmarks-forma)

Measured in a Daytona sandbox (`tools/daytona/run_playtest.py`, headless Chromium +
SwiftShader, 1280x720) — **not on this host**, which sat at load 110-172 with other lanes'
processes all session (`host_load_stamp.txt` records the load at the moment each run was
launched). The build the page executed is asserted from inside the page against the tarball
this worktree uploaded (`provenance` in `telemetry.json`), and the browser this driver opened
is closed in a `finally` block before the gameplay smoke starts.

| file | what it is |
|---|---|
| `telemetry.json` | full measurement record (presence, per-sightline stats, pixel pairs, abbey fps A/B, smoke exit code, errors) |
| `summary.json` | the one-line verdict: `pass`, `placed_rows`, `hidden_by_noland`, `pixel_pairs`, `abbey_fps_*`, `gameplay_smoke_exit` |
| `<sight>_after.jpg` | 1280x720 with the pack in (`?tier=full`, all ten rows must resolve) |
| `<sight>_before.jpg` | same pose under the `?noland=1` seam — the pack's absence |
| `<sight>_before_repeat.jpg` | the same `?noland=1` pose again, later frames, same page: the animation noise floor the pack diff is judged against |
| `placement_probe.ts` / `.txt` | host-side (no browser) audit: ground flatness under each rotated `.glb` hull + every clearance |
| `row_frame.ts` / `.txt` | the same ten rows measured against `Vineyard.ts`'s ACTUAL trellis segments and fence polylines (and the local a/r that says whether a prop stands inside the fenced block) |
| `header_audit.ts` / `.txt` | re-derives every number quoted in `Vineyards.ts`'s comments, incl. the `garrick_shack` admissibility scan (hard `Number.isFinite` guard on every metric) |
| `assets_manifest.txt` | per-asset bytes, drawn/unique triangles, material count, strict-mode status |
| `smoke_run/artifacts/summary.json` | the sibling run: `node tools/gameplay_smoke.cjs` on this build (exit code + its own tri-state tally + `3b_smoke.json`) |
| `../landmarks_vineyards_smoke.cjs` | the driver for that run (`tools/daytona/scenarios/`) |

Sightlines (poses are `teleport` + `aimAt`, standing in the lane): `vineyards_field`
(97,57 → 100,67: the two grape arbors, the row-head barrels, the trellis rows they extend),
`barn_press` (100,50 → 98,41.5: the pressing floor with the solved barn wall behind),
`garrick_shack` (92.5,50.5 → 96.5,51.2: the hut door-on, raid-camp knoll off to the right),
`raid_camp` (101,56.5 → 104.6,51.4: the Defias knoll and the looted barrels).

## Three things the reviewer must judge, all flagged by the implementer

1. **`garrick_shack` is not on the `LANDMARKS.garrickShack` anchor (112,60), and the scan says
   it cannot be there.** That anchor is the CENTRE of the camp `src/world/Vineyard.ts` already
   builds — a 5.6 x 4.8 m plank body, footprint x 108.04..115.96 z 56.27..63.73, straddling the
   lane on a ~15 % bank that rises east — and `Vineyard.ts` is read-only for this lane, so a
   second structure there grows through it. Independently the asset's hull is 4.62 m deep with
   its datum at the door plane: at the anchor it buries **1.49 m** and its box overlaps that
   camp (0.00 m); the apron variant at (107.5,62) buries 0.80 m and sits 0.00 m off the rotated
   bounding box of the Defias lookout pack at (105.5,64.5). `header_audit.ts` scans every 0.5 m
   cell of x 88..112, z 42..68 for a west-facing hut with bury ≤ 0.14 m, sink ≤ 0.08 m, ≥ 1 m
   off the procedural camp, ≥ 1.5 m off either camp pack, ≥ 2.0 m off my own props and ≥ 0.6 m
   off the metalled edge: **nothing within 17 m of the anchor passes** — the bank buries a hut
   on a door-plane datum by 0.14-1.57 m. 103 cells pass and they all start 17.2 m west of the
   anchor, on the flat bench past the raid-camp knoll; the shipped cell is the passing one with
   the most lane room (2.38 m off the metalled edge, 8.68 m from the procedural camp,
   3.60 m / 9.09 m off the two camp packs, flat to 0.059 m). It reads as Garrick's pressing hut
   by the lane with his camped-out shelter up the bank behind it. **Decision needed from the
   lane owner:** retire the procedural camp in `Vineyard.ts` — the hut then wants the anchor
   plus a terraced stone plinth, since no un-terraced cell on that bank is flat enough — or
   keep the shipped two-structure reading.
2. **The barn is solved at run time, and my first pass got it wrong.** `solveBarnSite` lands
   the barn at **(84, 39)** — footprint x 76.5..91.5 z 34..44 — not near (84, 26); an early
   version of my probe compared `NaN` distances in the tie-break and therefore kept the first
   candidate, which put the wine press INSIDE the barn. The probes now assert `Number.isFinite`
   on every metric, and every `barn=` number here is hull-corner to barn rect.
3. **The arbors' `rotY` was wrong and is now the row yaw.** This file first shipped them at
   2.8966 believing `PI − 0.245` preserved the trellis-row axis. It is 27.3° off: Vineyard.ts's
   `atan2(dz, dx)` chord angle and `rotY = atan2(dx, dz)` are complementary parameterisations.
   `rotY = 0.2311` (the row yaw itself) puts the long axis 0.0° off the row direction, audited
   in `header_audit.txt`. Same centres, same tiers, better ground (bury 0.013/0.044 m) — and
   `row_frame.txt` shows they stand *outside* the fence (local along-row a = 23.2 / 26.6 against
   the fenced ±21), 2.35 m / 5.69 m off the nearest trellis segment, so they read as the five
   rows carried on past the fence line.

Also for the record: `barrels#4` at (96.3,61) deliberately stands **inside** Vineyard.ts's
fenced block (a = 19.9, r = −0.19), 1.55 m past row 0's east end post and 0.62 m inside the
north rail, parked where the block's open east side meets the lane. And the closest this pack
comes to a mob is `arbor#1` → the (105,63) lookout spawn at 7.03 m centre-to-centre, which
wanders 6 m, so that mob can brush the arbor's west end; every other row is ≥ 8.9 m out.

## Run history (each run is a fresh sandbox, its own tarball, its own verdict)

| run | sha it measured | what it proved | status |
|---|---|---|---|
| `l3-vineyards-1` | `4389a97` | driver shakedown: presence counted at the governor's stepped-down tier (6 of 10 rows), whole-frame pixel diffs were noise-dominated, and `tools/gameplay_smoke.cjs` cannot `require` playwright-core by absolute host path inside a sandbox. Abbey pose measured 2.58 fps. | superseded, artifacts deleted, lessons in the driver |
| `l3-vineyards-2` | `f2856af` | **failed, and the failure is the finding**: it did everything run 1 could not (tier=full presence, prop-crop diffs against a same-load noise floor, abbey A/B) but tried to also run the gameplay smoke inside the same exec and was killed at `scenario: 240.1s` — `run_playtest.py` caps a scenario exec at 240 s (`step_timeout=240`, run_playtest.py:445-446). No artifacts, sandbox torn down. | superseded, no artifacts to keep |
| `l3-vineyards-3` | `5bb4b0d` | visual verdict v1: 10/10 rows at `?tier=full`, group absent under `?noland=1`, 2 of 4 sightlines clear the crop rule (the 4th had no noise floor because the driver was over-trimmed) | kept in `artifacts_run3/` |
| `l3-vineyards-4` | `5bb4b0d` | **gameplay smoke, plain URL**: exit 1, its own tally 85 pass / 2 adjudicated fails — the two auto-attack/GCD rows (GAME-KEY1, B14) + the recorded fps row | `smoke_run/` |
| `l3-vineyards-5` | `04b75e6` | **THE VISUAL VERDICT** (`artifacts/summary.json`, `pass: true`) | `artifacts/` |
| `l3-vineyards-6` | `04b75e6` | meant to be the `?noland=1` smoke ablation — **ran the plain URL instead**, because `--scenario-env` is dead (below). Accidentally useful: it is a second plain run, and it failed 9 checks including a loot-chain cascade, which is how the smoke's flakiness got measured | `smoke_run_noland/` |
| `l3-vineyards-7` | `04b75e6` | meant to carry `--fps-admissible` — also ran plain (same dead flag), and this time exited **0** with 87/88. Third plain sample | `smoke_run_fpsflag/` |
| `l3-vineyards-8` | `5703db8` | died at `scenario: 0.1s`: the runner uploads a scenario as ONE file (`/app/scenario.cjs`), so my wrapper's `require('./sibling.cjs')` could not resolve | no artifacts |
| `l3-vineyards-9` | `48be2f3` | **THE ABLATION**: same smoke at `?noland=1` (all landmark packs gone) — exit 1, 85/2, the SAME two named rows as run 4 | `smoke_run_noland_real/` |

The claim the lane rides on is the **conjunction** of run 5's and run 9's `summary.json`, with
run 4 as the with-packs smoke sample. Neither file imputes the other: run 5's driver leaves
`gameplay_smoke_exit: null` and points at the smoke artifacts.

## What the runs measured (run 5 visual, runs 4/6/7/9 gameplay smoke)

Visual (`artifacts/summary.json`, `pass: true`, 112.7 s of the 240 s cap, 0 console errors,
`provenance: VERIFIED`, bundle `index-BELoSJ84.js`):

- **Presence.** At `?tier=full`: group `landmark-vineyards` present, **10 children, 79 meshes,
  12,838 triangles, placed = 10** — which is also the proof that all five `.glb` files resolve,
  because a row whose model 404s never appears in `PropTable`. Under `?noland=1`: the group is
  **absent**. At the governor's own default URL it stepped to `minimal` (fps 7, render scale
  0.85 = 1088x612) and only the six `minTier:'low'` rows were ever placed (6 children /
  8,678 triangles) — nothing in this table is `minTier:'minimal'`, so a machine pinned to
  minimal sees none of these props, by design.
- **Pixels** (crop around where the props actually project, judged against a same-load noise
  floor, `mean |diff|` in grey levels / % of crop pixels moving > 20 levels):
  `barn_press` 12.94 vs 3.08 and 29.5% vs 3.8% → clear; `raid_camp` 13.78 vs 6.86 and
  39.9% vs 12.2% → clear; `garrick_shack` 8.48 vs 5.26 and 20.8% vs 8.5% → clear;
  `vineyards_field` 12.48 vs 10.71 → **NOT claimed**: that crop is dominated by waving canopy
  and grass, so its same-load noise floor swamps the pack. 3 of 4 clear, the rule needs 2.
- **No abbey regression.** 15 s of counted rAF frames at `teleport(0,22)` `aimAt(0,-2)`,
  `?tier=low`: **2.58 fps with the pack (39 frames) vs 2.50 fps with `?noland=1` (38 frames),
  ratio 1.03** — the vineyards are off-sight from the abbey and the measurement agrees. The
  absolute 10 fps gate is **NOT MET** on this renderer at any sha (round 2's own record at this
  pose: 4.1-4.6 fps; pacing here is 100% of frames over 250 ms), reported as not-met rather
  than quietly dropped.
- **Runtime proof of the barn the press is placed against**, read from the page's own console:
  `[vineyard] rows 5x34 m pitch 2.3 yaw 13.2° · barn @84,39 · clear: river 20.8 m, road 4.8 m`
  — exactly the site and clearances `placement_probe.ts` replays, so the press cluster's
  `barn=3.08 m` is measured against the build's actual barn.

Gameplay smoke (`tools/gameplay_smoke.cjs`, four sandboxes, identical game code):

| run | url | its own tally | exit |
|---|---|---|---|
| 4 | `?nosave=1` | 85 pass / 2 fail / 88 | 1 |
| 6 | `?nosave=1` (ablation intended, not delivered) | 79 / 8 | 1 |
| 7 | `?nosave=1` (fps flag intended, not delivered) | 87 / 0 | **0** |
| 9 | `?nosave=1&noland=1` | 85 / 2 | 1 |

Two findings, neither of them this lane's code: (i) **run 9 fails the same two rows as run 4**
(`the auto-attack toggle flips OFF and back ON while the GCD is running (GAME-KEY1)` and
`auto-attack ships ON so a stray keypress cannot stop a fight (B14); toggle is Digit6`) with
every landmark pack ablated — so these are not vineyard props, they belong to the combat/UI
lane; (ii) the smoke is **not deterministic at sandbox frame rate**: four identical-URL-ish
runs gave 79, 85, 85, 87 passes and exits 1, 1, 1, 0, with a 5-check loot-chain cascade
(`kills` stuck at 1, `mobsAlive: 40`) in run 6 that no other run reproduced.

## Harness findings (fleet, not this lane's fix)

- **Daytona evidence cannot currently prove which sha it rendered.** `vite.config.ts:4-16`
  bakes `__BUILD_SHA__` into the bundle precisely so an artifact self-reports its commit (the
  comment records the 2026-12-05 incident that motivated it), but `run_playtest.py` builds with
  plain `npx vite build` inside a tarball with no `.git` and no `BUILD_SHA`, so
  `git rev-parse` fails and every cloud-built bundle is stamped `'unknown'`. Direct proof in
  this lane: `smoke_run/artifacts/3b_smoke.json` → `"build": {"sha": "unlabelled", ...}`.
  My strongest available provenance is therefore "the page served the bundle this sandbox built
  from the tarball of the branch HEAD I had just pushed and committed" (`provenance: VERIFIED` +
  clean tree at launch), not "the page is sha X". One-line fix for whoever owns the runner:
  `env BUILD_SHA=$SHA npx vite build` (and it should not rely on `--scenario-env`, which is the
  next bullet).
- `tools/daytona/run_playtest.py` **parses `--scenario-env` (line 577) and never reads
  `a.scenario_env`**, so nothing is passed to any scenario. Proven by the two records above.
  Any lane that has been setting `BUILD_SHA` / `EXPECT_BUILD_SHA` / `FIGHT_BUDGET_S` this way
  has been running without them.
- A `--script` scenario is uploaded as the single file `/app/scenario.cjs`, so a scenario cannot
  `require` a sibling; it must be self-contained or require out of the extracted tree at
  `/app/tools/...` (which is what `landmarks_vineyards_smoke_noland.cjs` now does).
- `PropTable` hides a tier-unaffordable prop by turning its loaded root invisible, so a helper
  that counts `mesh.visible` over-reports; run 5's driver counts ancestor-effective visibility
  too (`effectiveVisibleMeshes`).
- My own `ln -sfn` link step was not idempotent: pointed at an existing directory it drops a
  nested symlink and still "passes". Found by running the smoke driver once on the host by
  accident (no browser was launched: it exited in 0.1 s at the curl step); the stray link and
  `/app` were removed and the driver now leaves an already-resolvable install alone.

## The lore-lane scope note (msg_5ebd7386cf56): what is measurable here

The note asks this family to re-centre the farm "ON its real plot polygon" and says the world
has "ZERO grape nodes". Measured against this branch:

- `src/data/layout.ts` contains **no plot-polygon table and no scenery building footprints**
  (`grep -n "plot\|PLOT\|farm\|FARM" src/data/layout.ts` returns only
  `farmPlots: v(-72, 42)` and the `farmW` road), and there is no `farm` anchor at (30,75). So a
  "~7 m off its own plot polygon" offset cannot be computed from repo data; the polygon's source
  has to be named before any anchor move is proposed. What I CAN say from my own probes: none of
  my ten props is inside another structure's footprint — nearest approaches are 3.08 m to the
  solved barn rect, 4.54 m to `Vineyard.ts`'s procedural camp, 0.95 m to an existing camp pack's
  rotated bbox (a box-to-box gap, so no geometry can touch), and `barrels#4` is inside the
  vineyard's own fence by design (`row_frame.txt`: local a 19.9, r -0.19).
- Grape geometry: `Vineyard.ts` already cards the five trellis rows, and this lane's two
  `grape_arbor` instances carry 16 fruit bunches each (16 cones, `vin_grape` /
  `vin_grape_dark`). If "harvestable LOOK from the road" is the target, the arbor has headroom
  under the 3,000-tri ceiling: 2,064 drawn triangles now, ~930 spare, i.e. ~38 more bunches,
  single-wound, no inner skins. That is one `.forma` rebuild plus one extra evidence pair, and
  it waits on the answer to the polygon question rather than on me.

Why the abbey fps claim is stated as an A/B and not as a number: the spec asks for ≥ 10 fps at
the abbey plaza pose (`teleport(0,22)`, `aimAt(0,-2)`) under `?tier=low`. Headless SwiftShader
on a 4-vCPU sandbox does not reach that on **any** sha — this repo's own round-2 record at that
pose is 4.1-4.6 fps (`playtests/round2/analysis/headline_numbers.json`) — so the driver reports
the absolute gate as NOT MET with that record attached and tests the claim that is actually
about this pack: with-pack fps ≥ 0.9 × `?noland=1` fps (the vineyards are off-sight from the
abbey, so the pack must cost nothing there).

## Re-running the placement probes (CPU only, no browser)

```
EB=node_modules/.bin/esbuild; D=playtests/round3/world-landmarks-forma/vineyards
$EB $D/placement_probe.ts --bundle --platform=node --format=cjs --outfile=/tmp/pp.cjs && node /tmp/pp.cjs
$EB $D/row_frame.ts      --bundle --platform=node --format=cjs --outfile=/tmp/rf.cjs && node /tmp/rf.cjs
$EB $D/header_audit.ts   --bundle --platform=node --format=cjs --outfile=/tmp/hd.cjs && node /tmp/hd.cjs 0.2311 2.0 88 112 42 68
```

All three import the REAL world math (`groundHeight`, `nearestRoadInfo`, `riverDist` /
`riverHalf`, `ROADS`, `LANDMARKS`) through `probe_entry.ts`, which re-exports
`src/world/Terrain.ts` and `src/data/layout.ts` — nothing is reimplemented except
`solveBarnSite`, whose replay is what pins the barn rect. `row_frame.ts` additionally replays
`Vineyard.ts`'s `at(row, along)` mapping (ROWS 5, ROW_LEN 34, ROW_PITCH 2.3, ROW_OFF 9.6,
yaw from the vineyard road's last chord) so the trellis segments and fence polylines are the
real ones rather than my reconstruction of them.

## Re-running the browser evidence (Daytona)

```
source /root/.daytona_env && DAYTONA_API_KEY=$DAYTONA_KEY \
  python3 tools/daytona/run_playtest.py --name l3-vineyards-3 --src . \
  --scenario script --script tools/daytona/scenarios/landmarks_vineyards.cjs \
  --out playtests/round3/world-landmarks-forma/vineyards --budget 25m

source /root/.daytona_env && DAYTONA_API_KEY=$DAYTONA_KEY \
  python3 tools/daytona/run_playtest.py --name l3-vineyards-4 --src . \
  --scenario script --script tools/daytona/scenarios/landmarks_vineyards_smoke.cjs \
  --out playtests/round3/world-landmarks-forma/vineyards/smoke_run --budget 12m
```

`run_playtest.py` uploads `git archive HEAD`, so commit before measuring and check
`provenance.served_matches_own_dist == "VERIFIED"` afterwards. Keep the two runs SEPARATE: the
scenario exec cap is 240 s and they do not both fit inside it (that is what killed
`l3-vineyards-2`).

## Perf discipline applied to the five assets (perf-lane handoff msg_97bdb6d0bb8d)

Checked against the `.forma` sources in `docs/references/forma/src/landmarks/vineyards/`:

- **No inner skins behind opaque shells.** `garrick_shack` is a solid `box() | cut(...)` body,
  not a hollow shell with lining planks. The only interiors modelled are the two dark plates
  that CLOSE a hole (`throat` 1.00 x 2.02 m behind the 0.55 m door cut, `window_dark`
  0.90 x 0.76 m behind the window cut) — leave them out and the player sees through the hut.
  Both are local patches, not full-frame layers.
- **One double-wound pane exists and is left as-is, which is what the handoff asked me to do
  rather than re-cut:** `lantern_glass = box(0.19, 0.19, 0.26)` is a closed 6-face box where
  1-2 faces would do — 19 cm across, at 2.4 m, beside an emissive flame. ~10 triangles.
- Family cost at `?tier=full`, ten props: **12,838 drawn triangles** (arbor 2,064 x2, press
  1,392, barrels 1,040 x5, raid camp 1,306, shack 812), at most 8 materials per asset. The
  scorecard this lane rides is the `?noland=1` A/B in `artifacts/summary.json` plus the abbey
  with/without ratio (where a vineyard dressing pack must cost nothing).

## Disposition — recorded from the coordinator's follow-up (task_4ef7e78c308e / ctx_76d8ef818115)

The close-out (`msg_fcfe9c35b9e7`, `lifecycle=completed`) came back adjudicated as
"Closed+verified; shack site stands; camp-retirement escalated; fleet findings promoted".
Recording what each of those leaves in the tree, because three of them are NOT changes I make:

1. **Closed + verified.** The assets, the ten-row table and every measurement above stand as
   measured. No further spend by this lane: per msg_609330a438f4 there was no polygon target,
   so no anchor nudge and no arbor rebuild — the ~930 triangles of per-arbor headroom stay
   UNSPENT, recorded as available.
2. **Shack site stands.** `garrick_shack` stays at `(96, 51)` `rotY -PI/2` (door west, 2.38 m
   off the metalled lane, flat to 0.059 m, 7.03 m from the `(105, 63)` spawn) and NOT on
   `LANDMARKS.garrickShack` (112, 60). No re-scan, no move.
3. **Camp retirement escalated — and note what it does NOT buy.** Retiring `Vineyard.ts`'s
   procedural camp (L337+, read-only to this lane) is now the vineyard lane owner's / the
   Director's call. Retiring it alone does not make the anchor usable: at (112, 60) a
   door-plane-datum hull buries 1.49 m in the ~15% east-rising bank and 0 of the 103 admissible
   cells in the x 88..112 / z 42..68 scan lie within 17 m of that point, so the anchor also
   needs a terraced plinth or an anchor move. Recorded so nobody merges the retirement
   believing the hut can then simply be re-anchored onto it.
4. **Fleet findings promoted (A–E below), and none of them is fixed in this branch** —
   `tools/daytona/run_playtest.py`, `vite.config.ts` and `tools/gameplay_smoke.cjs` are
   read-only here, so my scenarios carry three workarounds that should be DELETED when the
   tickets land, not fossilised: (i) the idempotent `ln -sfn` link step in
   `landmarks_vineyards_smoke.cjs` goes away once `playwright-core` is resolvable or the smoke
   takes a resolvable path; (ii) `SMOKE_EXTRA_QUERY` exists only because `--scenario-env` is
   dead, which is why `landmarks_vineyards_smoke_noland.cjs` is a file instead of a flag;
   (iii) `effectiveVisibleMeshes` in `landmarks_vineyards.cjs` exists because `mesh.visible`
   over-reports `PropTable`'s tier hiding.
5. **The merge is NOT done, and that is the one fact that changes what a reader of `main`
   sees today.** Reproduce it in two commands:
   `git show origin/main:src/world/landmarks/Vineyards.ts | grep -c "minTier:"` → **0** (main
   still carries the empty stub table), and
   `git ls-tree -r --name-only origin/main -- public/models/landmarks/vineyards` → **only
   `README.md`, no `.glb`**. My tip is not an ancestor of `origin/main` (main is 96 commits
   past our merge-base as of this dispatch). So: `npm run build` on `main` today ships a
   vineyard with ZERO Forma props, and the 12,838-triangle family, the 3-of-4 sightline pairs
   and the abbey ratio 1.03 are facts about `forma-vineyards@2b6308c`, not about `main`.
