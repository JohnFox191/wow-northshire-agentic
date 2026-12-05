# L3 SPEC — forma-road-markers (lane world-landmarks-forma, round 3)

You are ONE worker inside lane `world-landmarks-forma`. READ FIRST (in your worktree):
`docs/LANDMARKS_FORMA_CONTRACT.md` (frozen ownership/asset/placement contract) and
`src/world/landmarks/PropTable.ts` (FROZEN shared engine). Base = lane branch
`world-landmarks-forma` @ your worktree HEAD. Run `npm ci`. `npx tsc --noEmit` +
`npm run build` green. Do NOT spawn sub-workers.

## Deliverables (only inside YOUR owned paths)

Owned: `src/world/landmarks/RoadMarkers.ts` · `public/models/landmarks/road/*.glb` ·
`docs/references/forma/src/landmarks/road/**` · `docs/references/forma/renders/landmarks/road/**` ·
`tools/daytona/scenarios/landmarks_road.cjs` · `playtests/round3/world-landmarks-forma/road/**`.
Everything else READ-ONLY.

### 1. Forma assets (binary `/usr/local/bin/forma`; `forma spec` = language ref)
- `signpost_4way` — 2.8 m post, 4 readable arrow boards + chipped gold trim (rotY picks the
  primary arm; boards stay legible as boxes/slight extrusions — no tiny text3d under 0.12 m),
- `signpost_single` — 1.8 m two-arm waymarker for minor lanes,
- `stone_boundary_wall` — 4 m mossy stone wall segment, slight taper + capstones (straight;
  rotate rows to follow the farm plots),
- `field_fence` — 4 m two-rail wooden fence run, a post visibly leaning (Classic charm),
- `wolf_den_rocks` — boulder cluster with a dark cave mouth + scattered bones,
- reuse WITHOUT copying: the shipped `timber_footbridge.glb` goes in as an `absUrl` row
  at a real crossing — see below.
Pipeline/budget per contract: `--strict` watertight, <3000 drawn tris / <150 KB / ≤8 mats,
sources + quad PNGs committed. Datum ground-centre, front +Z.

### 2. Placement (fill `PROP_TABLE` in RoadMarkers.ts)
Signposts at real decision points (layout.ts `ROADS` + `LANDMARKS`):
- 4-way at the crossroads near the Abbey gate, ABBEY.gate (0,28) east shoulder — arms read
  Abbey / Goldshire (south) / Vineyards (SE) / Echo Ridge (N);
- single at the farmW fork (-30,30), the mineN spur (2,-58), the east road fork (22,4).
Stone walls + fences: west farm plots `LANDMARKS.farmPlots (-72,42)` field edges and along
farmW road shoulder; vineyard road (64,48)-ish shoulder; NEVER across a road spline centre
(offset ≥3 m from each polyline, roads are 5-7 m wide — probe with the distance-to-segment),
and NEVER where `waygate_arch`/well/log-pile rows already stand (check FormaProps.ts).
Wolf dens at `LANDMARKS.wolfSpot1 (-44,-55)` / `wolfSpot2 (38,-42)` ~6 m off the trails.
Timber footbridge (`absUrl '/models/timber_footbridge.glb'`, datum = DECK CROWN, track along
local -Z): one crossing where a trail dips at the river (RIVER_PATH/RIVER_WIDTH in layout.ts)
near the vineyard road — measure the water surface vs deck; if the deck can't clear water at
any nearby point without surgery, SKIP it and say so in your report rather than float it.
ALL rows `y:'ground'` except the bridge (yOff to clear water, state the probe numbers).
Zero floaters everywhere else; ground props with the heightfield (world-atmosphere audits).
Tiers: signposts 'low' (first 60 s of the player's walk), fences/walls 'low'/'full', dens
'full'. Nothing 'minimal' (keeps the boot tier at parity with the shipped set).

### 3. Evidence (Daytona — NOT local SwiftShader)
`source /root/.daytona_env && DAYTONA_API_KEY=$DAYTONA_KEY python3 tools/daytona/run_playtest.py
--name l3-road-<n> --src . --scenario script --script tools/daytona/scenarios/landmarks_road.cjs
--out playtests/round3/world-landmarks-forma/road --budget 25m`
Scenario (`node scenario.cjs <URL> <OUT>`; prelude from `tools/daytona/scenarios/forma_props.cjs`
+ spawn `node /app/tools/gameplay_smoke.cjs <URL>` real smoke, record exit) captures
before/after 1280x720 at `crossroads_signpost` (spawn sightline from (-12,52) looking at the
gate — this is the player's first view) and `farm_west` (fence/wall run), same pose with
`?noland=1` vs not, plus 15 s `?tier=low` fps at abbey plaza pose (0,22) (≥10 fps).
Commit artifacts.

### 4. Report
Commit on your branch, push it, `worker_done` with branch + sha + models/tris/KB +
falsifiable claims (tsc exit 0; `grep -c minTier:` ≥ N; GLB sizes; Daytona `pass: true`;
bridge placed/skipped + numbers).
