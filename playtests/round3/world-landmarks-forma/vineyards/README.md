# forma-vineyards — Round 3 evidence (lane world-landmarks-forma)

Measured in a Daytona sandbox (`tools/daytona/run_playtest.py`, headless Chromium +
SwiftShader, 1280x720) — NOT on this host, which was at load 124-147 with other lanes'
processes when this ran (`host_load_stamp.txt`). The build the page executed is asserted
from inside the page against the tarball this worktree uploaded (`provenance` in
`telemetry.json`), and the browser this driver opened is closed in a `finally` block before
the gameplay smoke starts.

| file | what it is |
|---|---|
| `telemetry.json` | full measurement record (presence, per-sightline stats, pixel diffs, abbey fps window, smoke exit code, errors) |
| `summary.json` | the one-line verdict: `pass`, `placed_rows`, `hidden_by_noland`, `pixel_pairs`, `abbey_fps_tier_low`, `gameplay_smoke_exit` |
| `<sight>_after.jpg` | 1280x720 with the pack in (`?nosave=1`, default tier) |
| `<sight>_before.jpg` | same pose under the `?noland=1` seam — the pack's absence |
| `<sight>_before_repeat.jpg` | the `?noland=1` pose again, later frames, in the same page: the animation noise floor the pack diff is judged against |
| `placement_probe.ts` / `.txt` | the host-side (no browser) probe that chose every coordinate and every `rotY` |
| `assets_manifest.txt` | per-asset bytes, drawn/unique triangles, material count, strict-mode status |

Sightlines: `vineyards_field` (lane, looking across the two grape arbors and the row-head
barrels), `barn_press` (barn-side approach: wine press + three barrel clusters),
`garrick_shack` (east at the shack door-on, existing procedural camp behind it),
`raid_camp` (south at the Defias knoll off the lane).

## Two things the reviewer must judge, both flagged by the implementer

1. **`garrick_shack` is not on the `LANDMARKS.garrickShack` anchor (112,60), and the probe
   says it cannot be there.** That anchor is the CENTRE of the camp `src/world/Vineyard.ts`
   already builds — a 5.6 x 4.8 m plank body, footprint x 108.04..115.96 z 56.27..63.73,
   straddling the lane on a ~15 % bank that rises east — and `Vineyard.ts` is read-only for
   this lane, so a second structure there grows through it. Independently, this asset's hull
   is 4.62 m deep with its datum at the door plane, so any west-facing placement up that bank
   buries the rear wall 0.80 m and leaves 0.00 m to the rotated bounding box of the existing
   Defias lookout pack at (105.5, 64.5). An exhaustive scan of x 96..112, z 42..68 for a
   west-facing hut with bury ≤ 0.14 m, ≥ 1 m from the procedural camp, ≥ 1.5 m from the
   existing packs and ≥ 0.6 m off the metalled edge returned exactly TWO admissible spots,
   both on the flat bench west of the raid-camp knoll; the row takes the better one
   (96, 51 — flat to 0.06 m, 8.68 m from the procedural camp, 3.60 m from the lookout pack,
   2.38 m off the lane). It reads as Garrick's pressing hut by the lane with his camped-out
   shelter up the bank behind it. **Decision needed from the lane owner:** retire the
   procedural camp in `Vineyard.ts` (then this hut wants the anchor plus a terraced
   foundation, which is a small second `garrick_shack` variant) or accept the two-structure
   reading.
2. **The barn is solved at run time, and my first pass got it wrong.** `solveBarnSite` lands
   the barn at (84, 39) — footprint x 76.5..91.5 z 34..44 — not near (84, 26); an early
   version of my probe compared `NaN` distances in the tie-break and therefore kept the first
   candidate, which put the wine press INSIDE the barn. `placement_probe.ts` replays the
   solver correctly and every `barn=` number here is measured hull-corner to barn rect.

## What the shakedown run (superseded coordinates) taught

A first Daytona pass of this scenario, before the coordinate fixes, cost one sandbox and
three lessons now built into the driver: the quality governor steps the default tier down to
`low`, where only the six `minTier:'low'` rows place, so presence is measured under
`?tier=full` where all ten must resolve; whole-frame pixel diffs between two page loads of an
animated world are noise-dominated (1.6-3.6 grey levels of same-pose noise vs 1.5-5.1 for the
pack), so the diff is now measured inside a crop around where the props actually project and
judged against a same-load noise floor; and `tools/gameplay_smoke.cjs` cannot run inside the
sandbox as-is because it `require`s `playwright-core` by absolute host path, so the driver
links `/usr/local/lib/node_modules/playwright-core -> /app/node_modules/playwright-core`
first and reports `NOT-RUNNABLE` rather than a false game failure if that is impossible.
That run also measured **2.58 fps** at the abbey plaza pose, which is why the driver now
measures an abbey A/B (with pack vs `?noland=1`) and reports the spec's absolute 10 fps gate
as NOT MET with this renderer's own round-2 record attached (4.1-4.6 fps at that pose,
`playtests/round2/analysis/headline_numbers.json`).

## Re-running the placement probe (CPU only, no browser)

`placement_probe.ts` re-imports the REAL world math (`groundHeight`, `nearestRoadInfo`,
`riverDist`/`riverHalf`, `ROADS`, `LANDMARKS` from `src/world/Terrain.ts` +
`src/data/layout.ts`) through `probe_entry.ts`, then measures the ten shipped rows of
`src/world/landmarks/Vineyards.ts`: a 3x3 ground grid over each ROTATED footprint (sink and
bury against the `y:'ground'` datum), the distance to the nearest procedural trellis row
line, to the solved barn rect, to the metalled road edge, to the existing Forma camp packs
and to the mob spawn centres. The second block derives each row's `rotY` from the closest
point of the vineyard lane polyline, per the front convention recorded in the file header.

```
npx esbuild playtests/round3/world-landmarks-forma/vineyards/placement_probe.ts \
  --bundle --platform=node --format=cjs --outfile=/tmp/probe.cjs && node /tmp/probe.cjs
```

The barn is not a constant: `src/world/Vineyard.ts` solves its site at runtime (nearest to
the rows with `riverClear >= 8 m`, `roadClear >= 4.5 m`), so that solver is re-implemented
line for line in the survey that produced `placement_probe.txt` — on the current base it
lands the barn at (84, 26), footprint x 76.25..91.75 z 20.75..31.25, and every `barn=`
number in the table is the clearance to that rect.
