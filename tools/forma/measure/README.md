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
  (a) `world.heightAt` sampled under the footprint → `floatCm` / `sinkCm` / `groundSpreadCm`
  (a flat-based prop on a slope lifts its downhill feet), and (b) the **22 solid wall bands parsed
  straight out of `World.ts`** → `wallBandsIntersected`. Flags roll up into
  `grounding_and_collision_flags`, and `--quick`-independent helper
  `/tmp/opencode/forma-forge/measure/placement_collision_check.py` recomputes the same test
  statically from the `.glb` bboxes + the table's `rotY`, so the two methods cross-check.
* **`missing_assets`** — filesystem before the run + HTTP 4xx during it + `ModelLibrary`'s own
  "could not load" warning. A missing asset downgrades the run to `status: "PARTIAL"`; it never
  fails the harness.

## Port / process discipline

Binds 4314 and only ever closes its own `http.Server`; if a sibling holds a port it moves *forward*
(4315…4322) and never kills a foreign PID. Exactly one Chromium instance runs at a time and is
closed in a `finally`.
