# PERF_BASELINE — SwiftShader FPS + renderer cost census (BEFORE optimisation)

**Measured by:** Render Performance & SwiftShader FPS Lead · **Branch:** `perf-render`
**Build under test:** `dbb6de5` (merged state + the additive `?tier=` bench hook; no
optimisations applied yet). **Host:** 1× B300 box, **no GPU** — Chromium 156 over
ANGLE/**SwiftShader** (software WebGL2), 1280×720, same launch flags as the Daytona
fleet (`--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader …`).

> **Caveat — the box was ~2× oversubscribed** (loadavg ≈ 44 on 24 cores) from other
> lanes during the run, so these absolute fps are **directionally pessimistic**. The
> Director independently measured p50 ≈ 4.2 fps on `main` (a06d1a3) the same way; the
> Daytona cloud referee (`tools/daytona`) produces the authoritative isolated numbers.
> Draw calls / triangles / object counts are **structural and load-independent**, so the
> cost census below is exact regardless of host contention.

## 1. Method (honest measurement — see `tools/perf/fps_local.cjs`)

* `window.requestAnimationFrame` is patched in an **init script** before any game script,
  so every frame is counted **and timestamped with the raw rAF timestamp**. `fps =
  frames/Δt`; p50/p95/p99/worst are derived from consecutive **raw, unclamped** frame
  deltas — never from `__WOW_DEBUG__().state().fps` (the in-game sampler, which after the
  eb9c93a fix is honest but which we deliberately bypass as an independent referee).
* Six named scenes are driven purely through `window.__WOW_DEBUG__.teleport(x, z)`
  (canonical landmark coords) + `aimAt`; **each teleport's landing is verified** from the
  debug probe (`position_reached`, target within 2.5 m; the 6 scenes span 148 m so
  position-driving is proven). `gm.aggroAll('kobold')` loads the open-field scene.
* Conditions: `default` (live auto-governor, what a real player gets), `perf` (`?perf=1`,
  the shipped low tier), `high` (`?tier=full&lock=1`, frozen high tier = the raw scene).
* Fixed 20 s window per scene, one screenshot per scene.

## 2. BEFORE table — average fps / p50 frame ms (20 s windows, contended host)

| scene | default fps | perf fps | **high fps** | high p50 ms | high worst ms |
|---|---|---|---|---|---|
| spawn_vista | 5.2 (→low) | 5.5 | **2.4** | 400 | 617 |
| abbey_exterior | 4.0 (→minimal) | 5.8 | **2.5** | 400 | 633 |
| abbey_interior | 2.9 (→minimal) | 6.5 | **3.6** | 267 | 483 |
| vineyard | 4.2 (→minimal) | 4.8 | **3.3** | 300 | 633 |
| echo_ridge_mine | 4.1 (→minimal) | 8.2 | **3.3** | 300 | 433 |
| open_field_aggro | 9.1 (→low) | **10.6** | 6.4 | 150 | 267 |

**Merge gate `>= 10 fps`: FAILS everywhere except the sparse open-field on `perf`.**
Worst sample 2.4 fps (high, locked). The auto-governor alone (viewport scale + grass) buys
only 2.4 → 2.9–4.2 because — per the Daytona FLEET — the cost is **fixed per-frame**, not
pixels, so shrinking the framebuffer caps out around 4–5 fps.

## 3. Renderer cost census (structural, load-independent — `tools/perf/census.cjs`)

`renderer.info` is essentially **scene-independent** for the static world:

| metric | value (constant across scenes) |
|---|---|
| geometries (buffers) | **447** |
| textures resident | **46** |
| compiled shader **programs** | 45–52 (lazily, up to 52 once every variant is used) |
| scene-graph **objects** | **594** (589–593 visible) |
| triangles | ~86k–124k per view |

**Draw calls per frame vary with what is on screen (frustum culling is working):**

| scene | draws/frame (high tier) |
|---|---|
| vineyard | **411** |
| echo_ridge_mine | 391 |
| spawn_vista | 354 |
| abbey_exterior | 346 |
| abbey_interior | 265 |
| open_field_aggro | 124 |

### Per-subsystem draw attribution (structural meshes, `__sceneCensus`)

| subsystem | meshes | owned by |
|---|---|---|
| **abbey** (group) | ~76 /frame | `src/world/Abbey.ts` — **the #1 offender** |
| river | ~33 /frame | `src/world/River.ts` |
| vineyard | ~30 /frame | `src/world/Vineyard.ts` |
| mine | ~27 /frame | `src/world/Mine.ts` |
| **player avatar** | ~27 /frame | `src/entities/**` — **off-limits (B10, gameplay-data lane)** |
| dressing (grass/trees/rocks) | ~25 draws, **246k tris** | `src/world/Dressing.ts` (already instanced) |
| sky | ~21 /frame (20 cloud cards!) | `src/world/Sky.ts` |
| **NPCs + enemies + VFX** (unnamed scene groups) | **~60+ /frame** | `main.ts` wiring → `entities/`, `vfx/`, `ui/` — **off-limits** |

## 4. Findings (what this tells the fix)

1. **The gate is a draw-call / program / traversal problem, not a pixel problem.** ~340
   draw calls + 50 shader programs + 594 objects traversed every frame dominate the fixed
   ~215 ms/frame the FLEET measured. Confirmed independently: `tools/perf/probe_cost.cjs`
   and the texture audit (`perf-tex`) show fill-rate is already at the SwiftShader floor
   (aniso = 1, mipmaps on, zero per-frame uploads — bilinear is 4 taps regardless of source
   size), so render scaling cannot rescue the gate.
2. **The abbey is the single biggest world offender**: ~76 draw calls from ~76 distinct
   materials (each bespoke `lam('book'/'gold'/'blood'/…)` colour, each lancet window, each
   trim = its own draw + program). → collapse solid-colour fittings into a shared
   vertex-coloured material (`Kit.flat()`).
3. **A large slice of the per-frame draws belongs to off-limits lanes**: the player avatar
   (~27) and the unnamed NPC/enemy/VFX scene groups (~60+), densest at the abbey (25 NPCs
   cluster at the plaza). This caps what world-side work alone can reach and is routed to
   `entities/`/`vfx/`/`ui/` in `docs/PERF_WIRING_REQUEST.md`.
4. Sparse scenes already clear the bar (open-field 10.6 on perf) — the cost is **scene
   density**, so per-tier density/culling is a legitimate lever.

## 5. Artifacts
- `tools/daytona`-style telemetry + 18 screenshots: `/tmp/opencode/perf-render/baseline/`
- before (high-tier) screenshots: `docs/PERF_before_after/before/*.png`
