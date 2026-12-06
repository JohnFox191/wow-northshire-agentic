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
| `l3-vineyards-3` | final sha of this branch | the visual/geometry verdict: presence + prop-crop pixels + abbey with/without ratio + the runtime `[vineyard] barn @x,z` line | `artifacts/summary.json` |
| `l3-vineyards-4` | same final sha | the real-gameplay verdict, alone in its sandbox so the whole 240 s cap belongs to `tools/gameplay_smoke.cjs` | `smoke_run/artifacts/summary.json` |

The claim the lane rides on is the **conjunction** of run 3's and run 4's `summary.json`.
Neither file imputes the other: run 3's driver leaves `gameplay_smoke_exit: null` and points at
run 4's artifact, and run 4 says nothing about pixels or fps.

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
