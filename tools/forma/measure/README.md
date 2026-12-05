# `tools/forma/measure` — aggregate in-scene Forma budget harness (L3G)

Reproducible measurement of what the shipped Forma `.glb` dressing props actually add to the live
render, per quality tier, at seven fixed camera poses — the census the SwiftShader ≥10 fps gate is
judged on, plus 1280×720 screenshot proof.

```bash
node tools/forma/measure/scene_measure.cjs                 # full official run (waits for assets)
node tools/forma/measure/scene_measure.cjs --quick --skip-build --wait-assets=0   # ~90 s smoke
```

| flag | meaning |
|---|---|
| `--tiers=a,b` | default `full,low,minimal`; each is a **separate boot** with `?tier=` |
| `--quick` | 2 poses, `full` only, no dynamic phases — plumbing smoke test |
| `--poses=f,g` | only these camera poses (`POSES[].key` prefix). The grounding audit covers the whole placed group whatever poses you pick, so re-grading a handful of props after a re-spot costs minutes, not half an hour |
| `--addpose=px,pz,ax,az` | stand the camera where the fixed table does not go, aimed at a prop that just moved off-poses (repeatable). Same rig, same census discipline |
| `--skip-build` | reuse `dist/` instead of rebuilding |
| `--no-shots` / `--no-settier` | skip screenshots / skip the `governor_minimal` phase |
| `--wait-assets=N` | minutes to wait for the placement table's `.glb` to appear (default 35) |
| `--port=N` / `--dist=DIR` | server port (default 4314, forward-only) / build output |

Outputs: JSON blob + human table on **stdout**, the same JSON in
`/tmp/opencode/forma-forge/measure/result.json`, JPEGs in `…/measure/shots/`.

## Files

| file | role |
|---|---|
| `scene_measure.cjs` | driver: asset wait → vite build (60 s × 6 retry if a peer has `src` red) → own static server on 4314 → ONE headless SwiftShader Chromium → per-tier boots → census → aggregation |
| `entry.ts` | **scratch boot** — a verbatim copy of `src/main.ts`'s 22 boot/registration lines plus the `window.__MEASURE__` surface. `src/` is never edited and `index.html` still points at `/src/main.ts` |
| `props-shim.ts` | generated before every build: re-exports the real `src/world/FormaProps` if present, else a stub that throws `FORMA_PROPS_MISSING` so a peer file that has not landed yet can never turn the build red |
| `measure.html` | copy of `index.html` whose module script points at `entry.ts` |
| `vite.config.mts` | mirrors the repo's `vite.config.ts` (esnext/esbuild/no sourcemap) with three harness deltas: `root` = repo root, `input` = `measure.html`, `outDir` = `/tmp/opencode/forma-forge/measure/dist` + `base:'/'` |
| `src_introspection.cjs` | pure readers for the game's **own** data, no browser/build/port: the placement table (with landmark arithmetic reduced to real numbers) and the solid wall bands out of `World.ts`. Shared by the driver and the offline re-grader, so a recorded run can be re-interpreted with later fixes. Prove it with `--selftest` |
| `rejoin_audit.cjs` | re-grades a recorded `result.json`'s grounding/wall audit offline from the Box3s it stored — census numbers untouched, only the join, band labels and flag policy recomputed. Marks `join_stale` when a placement row has moved since the run |
| `compare_baselines.cjs` | PRE-FIX vs POST-FIX report: per-pose Δcalls/Δtris both sides, mesh-per-instance merge evidence, flags cleared vs added. `--csv` writes `compare_pre_post.csv` |

**Useful flags:** `--selftest` (parsers only, no browser), `--baseline=PRE-FIX|POST-FIX` (stamped into
`meta.baselineKind`), `--quick` (2 poses), `--no-bus` (skip the dynamic phases), `--tiers=full`,
`--wait-assets=N`, `--skip-build`, `--dist=`.

## Method (and why it is shaped this way)

1. **Boot** mirrors `main.ts` exactly (system order `world → player → npcs → … → audio`), so the
   census is of the real game, not a stripped scene. `?tier=` is applied **before** `game.start()`,
   i.e. before `World.init` and before any prop placement — the tier is then correct at build time.
2. **`before`** = the 7 poses with no Forma props at all. **`after`** = the same poses after the
   wiring under test, exactly `docs/FORMA_PLACEMENT.md` §1:
   `const fp = buildFormaProps(game); if (fp) game.scene.add(fp);` — awaited until the async
   `ModelLibrary` fill lands (or 4 s of quiet, 60 s cap), because `buildFormaProps` returns a
   synchronously-empty group and fills it later.
3. **Census** = median of 3 `renderer.info.render.{triangles,calls}` reads spaced by real *rendered
   frames* (one frame's number wobbles with roaming mobs), plus `memory.{geometries,textures}`,
   program count, backing-store size and the scene-graph tree.
4. **No fps.** Coordinator ruling `msg_dbf28f453efd`: this host runs at load average ~70-110, so an
   on-host wall-clock frame rate is inadmissible — fps belongs to the Daytona perf lanes. Poses are
   therefore settled by **rendered frame count**, never by seconds, and `uptime`/`loadavg` are
   recorded as context only.
5. **The auto quality governor is pinned** by the entry: a starved SwiftShader run would trip
   `sampleFps` (`avg < 10 → low`, `avg < 5 → minimal`) *mid-census* and silently invalidate the tier
   table. The dynamic behaviour is instead measured deliberately, as two extra phases of the `full`
   boot:
   * `bus_minimal` — only `game.bus.emit('quality.tier', {tier:'minimal'})`, so render scale and far
     plane are unchanged: it isolates the prop-hiding lever `FormaProps` subscribes to.
   * `governor_minimal` — the real `Game.setTier('minimal')`: viewport ×0.65 + far 260 + that same
     bus event. This is what a live low-frame-rate session ends up rendering.
6. **Camera poses** teleport the player and orbit-to-aim with the same maths as
   `window.__WOW_DEBUG__`, but through the entry's own handle so a UI-side regression cannot blind
   the harness. Poses: (a) spawn vista → abbey, (b) abbey plaza, (c) farmstead well, (d) mine
   portal, (e) kobold camp A, (f) waygate, (g) vineyard/Defias camp, plus two nave-interior proof
   shots (5.5, 8) and (4, 10) for the interior collision check.
7. **`/models/*` is served live from `public/models/`** by the harness's own server, so an asset that
   lands mid-run still shows up; everything else comes from the built `dist`.
8. Missing `.glb` are reported three ways (filesystem before the run, HTTP 4xx per run, and the
   `ModelLibrary` "could not load" warning), and the run is marked `PARTIAL` instead of failing.

## Reading the output

* `per_tier.<tier>.per_pose.<pose>` → `triangles`/`calls` (median census), `before`, and
  `delta_vs_before` (`triangles`, `calls`, `geometries`, `textures`).
* `totals_added` → per tier: `triangles`/`calls` summed across the 7 poses, the worst single pose,
  `objects` (top-level instances) and `meshes`, `prop_triangles_as_placed`, and the memory deltas.
* `per_tier.<tier>.wiring.per_asset_cost` → triangles/meshes **per `.glb`**, joined back to the
  placement table by each instance's `tag` — which prop to trim.
* `missing_assets`, `screenshots`, `meta.webglRenderer` (must say SwiftShader), `meta.status`.

## Clock discipline

Every timing claim names its clock **in the key name** (coordinator ruling `msg_61e667227fd6`), and
`meta.clockLegend` in `result.json` spells the legend out:

| suffix | clock | what it covers |
|---|---|---|
| `*_wall` | host `performance.now()` / `Date.now()` | page boot, first frame after goto, the async `.glb` fill await (`fill_ms_wall`), harness duration. Durations only — never divided into a frame rate. |
| `*_frames` | `renderer.info.render.frame` | how many real frames a pose was held (`settle_frames`, `census_frames`). Clock-free. |
| `*_sim_s` | `window.__game.time` (dt-**clamped**) | `pose_hold_sim_s`: game time elapsed across a pose hold. Frame-rate independent by construction. |
| *(none)* | clock-free | `renderer.info` triangles/calls/geometries/textures and screenshot bytes — reported with capture pose + tier + render scale instead. |

**No fps, anywhere.** `game.quality.fps` is explicitly deleted from every snapshot. Poses are settled
by frame count, and `uptime`/`loadavg` go in as `meta.hostContextNotAMeasurement` — context, never a
proxy for a frame rate.

## What else it reports besides the census

* **`per_asset_cost`** — triangles / meshes **per `.glb`**, by joining each placed instance's `tag`
  back to the placement table. This is what shows whether a budget miss is one heavy asset or the
  simple fact that every camp is 20+ separate primitives (i.e. draw calls, not triangles).
* **`collision_audit`** — for every placed instance, the real world-space `Box3` versus
  (a) `world.heightAt` sampled at the four footprint corners + centre, and (b) the **22 solid wall
  bands parsed straight out of `World.ts`** → `wallBandsIntersected` (labelled `"east transept"`,
  not `"band"`). A flat-based prop on a slope has **four** possible failures and only two of them
  are what a naive "is it floating?" test sees — with `base = bbox.min.y`, `gmin/gmax` the sampled
  ground, and `floatCm = base − gmax`, `sinkCm = gmin − base`:

  | derived | means | visible? |
  |---|---|---|
  | `floatCm > 0` | the whole prop stands proud of its ground | yes, rare |
  | `sinkCm > 0` | the whole prop is buried in a hollow | yes, rare |
  | `baseBuriedCm = max(0, −floatCm)` | the **uphill** ground stands above the base plane → the prop is buried on one side and reads as a stub | **yes, and the common case** |
  | `footAirGapCm = max(0, −sinkCm)` | the **downhill** feet hang in the air | often masked by grass/aprons |

  A uniform `yOff` cannot fix the last pair: sinking buries the uphill side deeper and widens the
  gap under the downhill feet — only per-foot grounding, a smaller footprint, or a flatter site does.
  `grounding_and_collision_flags` carries `center` (bbox centre — always honest) plus `at` (the
  table's x/z) and `join_stale` when the table row has moved since the artifact was recorded.
  Because the mine and abbey are painted-flat meshes over uneven heightfield, a large
  `baseBuriedCm` there is a *heightfield-vs-painted-surface* disagreement: **check the screenshot
  for that pose before moving anything.** `/tmp/opencode/forma-forge/measure/in_frame.cjs` answers
  "is this prop even in that shot?" from the recorded camera (`±42.8°` = 55° vertical fov at 16:9).
  `/tmp/opencode/forma-forge/measure/placement_collision_check.py` recomputes the wall test
  statically from the `.glb` bboxes + the table's `rotY`, so the two methods cross-check.
* **`meta.shaBuilt` / `meta.buildClass`** — the SHA the *bundle* was compiled from, captured at the
  moment vite succeeded (not at aggregation: a shared branch keeps moving during a 30-minute run),
  plus the stamp that this is a **branch build via the scratch measure bundle**, not merged `main`.
  ⚠ `public/models/*.glb` are served **live** from the working tree, so the measured *geometry* is
  whatever the asset lane had committed during the run, while the *code* is pinned to `shaBuilt`.
  A run that predates the stamp (the PRE-FIX baseline) carries `meta.shaBuiltDerivation` instead:
  the SHA reconstructed from the bundle's mtime against `git reflog`, with the reasoning written out.
* **`missing_assets`** — filesystem before the run + HTTP 4xx during it + `ModelLibrary`'s own
  "could not load" warning. A missing asset downgrades the run to `status: "PARTIAL"`; it never
  fails the harness.

## Proving a merge pass did not change how the world looks

`compare_baselines.cjs` gives the cost side; the pixel side is two ImageMagick numbers over the
two runs' shots (same poses, same fixed camera rig, so any difference is real):

```bash
compare -fuzz 30% -metric AE shots_pre/<pose>_after.jpg shots_post/<pose>_after.jpg null:
```

At 540fd50 vs c72fb63 the answer was: **0 / 25 / 69 differing pixels** at the static poses
(farmstead, spawn, mine) out of 921 600 — i.e. the per-material merge is visually lossless. The
only large numbers were the two camp poses (0.64 %, 0.33 %) and the diff heatmap localises them to
*roaming wolves, the campfire flicker phase, and the player's idle animation*, plus the poses where
props genuinely moved. Reading the heatmap (`compare … diff.jpg`) is what turns "the images differ"
into "these three known-dynamic things differ".

## The grounding sampler, and why it samples the ORIENTED footprint analytically

A flat-based prop on sloping ground fails in four ways; the two obvious ones (`floatCm`, `sinkCm`)
are the rare ones. The audit therefore also reports `baseBuriedCm` (ground standing above the prop's
own base plane — it disappears into an embankment) and `footAirGapCm` (feet in the air downhill).
The real failure is the *combination*: uphill side buried, downhill side gaping, which only shows up
in the relief across the footprint (`groundSpreadCm`).

Getting the relief right means sampling ground **under the model**, not under its bounding box, and
two obvious approaches both lie:

1. **AABB corners.** A prop placed with `rotY` has a world-aligned box *bigger* than the prop. The
   waygate arch is 7.09 × 1.83 m; turned 33.7° its AABB is 6.76 × 5.36 m, so the corners sit up to
   1.7 m outside the model and the relief came out 216 cm where a hand probe of `heightAt` said 113.
2. **`Box3.applyMatrix4(inverseMatrix)`** to get back to local space looks exact but is not: it
   re-axis-aligns whatever it transforms, so the "local" footprint came out **8.6 × 8.21 m** for the
   same 7.09 × 1.83 m arch — the same inflation, just moved into the sampler.

So `entry.ts` solves it in closed form. A placement is yaw + translation, and a `w × d` rectangle
turned by θ has world AABB `W = w·|cosθ| + d·|sinθ|`, `D = w·|sinθ| + d·|cosθ|`. That 2×2 system
inverts exactly (`det = cos 2θ`), giving the true `w × d`; the corners are then
`centre + a·(cosθ,−sinθ) + b·(sinθ,cosθ)`. Nine samples: four corners, four edge midpoints, centre.
Recorded per instance as `footprintMode: "obb-9pt-analytic"` with `footprintSize`, `aabbSize`,
`rotY`, `footprintCorners` and `groundSamples`, so the numbers are re-derivable. At θ = ±45° the
system is singular and the artifact falls back to `aabb-9pt` and says so — the well (`rotY 0.785`)
is the one instance where the footprint genuinely cannot be recovered from an AABB.

### The grounding sampler, and why it samples the ORIENTED footprint analytically

A flat-based prop has FOUR failure modes; `floatCm`/`sinkCm` (both anchored to the prop's base
plane) only see the two rare ones. The audit therefore also reports `baseBuriedCm` (ground standing
above the base plane — the uphill side disappears into the slope) and `footAirGapCm` (downhill feet
in the air), plus `groundSpreadCm` = relief across the footprint, the quantity that catches the
common failure: a long flat base on sloping ground.

Getting relief right means sampling ground under the **model**, not under its bounding box, and two
obvious approaches both lie:

1. **AABB corners.** A prop placed with `rotY` has a world-aligned box *bigger* than the prop. The
   waygate arch is 7.09 × 1.83 m; turned 33.7° its AABB is 6.76 × 5.36 m, so corners sit up to
   ~1.7 m outside the model — relief measured 216 cm where the integrator's hand probe of
   `heightAt` said 113 cm.
2. **`Box3.applyMatrix4(inverse(matrixWorld))`** to recover the local footprint looks exact but is
   not: `Box3` transforms re-axis-align their input, so rotating inflates it — the same arch came
   back as 8.6 × 8.21 m. (Found by pass 3: the sampler disagreed with a hand probe in the other
   direction.)

So `entry.ts` solves it in closed form. Placement is yaw + (uniform) scale; a w × d rectangle turned
by θ has world AABB `W = w·|cosθ| + d·|sinθ|`, `D = w·|sinθ| + d·|cosθ|`. The 2×2 system inverts
exactly (`det = cos 2θ`; the only singular case is θ = ±45°, where the sampler falls back to the
AABB and says so in `footprintMode`). The nine samples (4 corners, 4 edge midpoints, centre) are
recorded per instance with `footprintMode: "obb-9pt-analytic"`, `footprintSize`, `aabbSize`,
`rotY`, `footprintCorners`, `groundSamples` — re-derivable from the artifact.

## Port / process discipline
Binds 4314 and only ever closes its own `http.Server`; if a sibling holds a port it moves *forward*
(4315…4322) and never kills a foreign PID. Exactly one Chromium instance runs at a time and is
closed in a `finally`.
