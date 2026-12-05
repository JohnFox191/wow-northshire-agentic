# PERF-2c — the Abbey's residual frame cost, decomposed by category (measurement only)

**Worker:** `perf-2c` (task_c768d9f99188) · **Date:** 2026-12-05 · Qwen3.8-Flash-Next-NVFP4 on 1×B300,
all fps measured in **Daytona SwiftShader** (warm snapshot), never on the host.

---

## The three sentences that matter

> **1. The decomposition asked for:** Most of the lane's R5 gain comes from the **`dressing` group**
> (merged trees / rocks / grass-cards), which is worth **+1.83 fps / +41.6 ms per frame — 87 % of the
> 47.8 ms the whole four-category R5 removal buys — while removing only ~6 of the ~79 draw calls and
> ~31.5 k of the ~42.1 k triangles.** Forma props (+0.20 fps), water (+0.15), sky dome (+0.02) and
> bank dressing (−0.05) are all inside this clock's ±0.25 fps noise band.

> **2. The gate answer (does 13.71 → ~4 layers/px buy ≥ 10 fps?): NO — not remotely.** Coverage is
> the *minority* term. The largest single coverage cut I could make at the hero pose (`C_abbey`,
> −7.93 layers/px, more than half the frame's overdraw) bought **+0.77 fps**. Fitted to all 25 rungs,
> the frame costs `ms ≈ 10.2 + 1.13·(tris/1 000) + 1.84·(layers/px)`: at constant geometry, dropping
> to 4 layers/px predicts **155 ms = 6.5 fps**, not 10. Ten fps (100 ms) needs the triangle count cut
> from 125 k to ~73 k — **−42 % of the scene's triangles.**

> **3. The ceiling (what geometry deletion can ever buy here): +10.70 fps (5.80 → 16.50).** Hiding
> every named category, hero geometry included, reaches 16.5 fps — so ≥ 10 fps *is* reachable by
> deletion, but only by deleting the ground and the Abbey: **76 % of the framebuffer changes**, and
> 153 drawables vanish. The shippable part of that budget is the invisible ~24 % of the frame (see
> §5–6). `main`'s B42 FINAL already reversed the original `KILL` on this point; what this document adds is
> the ceiling, the cost model, and the **3.33 % pixel cost** that makes it a bounded culling budget
> rather than a naming exercise (§4.7). The original `KILL` was reached at a resolution below its own
> noise floor: 1–4 layers/px × 1.84 ms/layer = 2–7 ms against a ±7 ms band.

---

## 0. What this task is, and what it is not

The lane's kill-or-cure ladder (**B42 = MEASURED = KILL**) established that removing 1–4 layers/px of
invisible full-frame *dressing* moves the Abbey's fps by −0.3 … +0.1 (noise) at `renderScale` 0.55
and 0.45, while its last rung — sky + river + dressing + forma props together, ~80 draw calls and
~42 k triangles — bought **+2.8 fps @ 0.45** (6.4 → 9.2). That lane attributed the residual to
*"the hero chunks themselves + terrain fill"*. **That attribution was an inference, not a
measurement:** its ladder never hid the Abbey's own merged meshes and never hid the terrain.

This document measures it, so the README can carry a measured sentence — and, because the measurement
did not agree with the inference, says so.

**Scope discipline honoured — with the right test.** The honest zero-edit test is against the
**merge-base**, not against `origin/main`: `git diff $(git merge-base origin/main HEAD) HEAD -- src/`
is **empty — zero edits to `src/**` by me**. (`git diff origin/main HEAD -- src/` is *not* empty, and
saying so would have been a false claim in the other direction: `main` moved forward 6 commits while I
measured, so that diff shows main's new work as if I had deleted it. Everything was driven from the
console through `window.__game`, toggling `Object3D.visible`: the identical experiment without a code
seam, so the concurrent `perf-render` lane could not be collided with. New files are confined to
`tools/perf/`, `tools/daytona/`, `docs/PERF_*`, `playtests/perf2c/`.)

## 1. Rig, clock and provenance (read before trusting any number below)

| item | value | how it is known |
|---|---|---|
| build | `e6d852cf4279` on `perf-2c-overdraw`, worktree **clean**; `src/` identical to `main` **at the merge-base `5cafd86`** | derived from `git` at tarball time by `fleet.py`, stamped into the artifact |
| …and does it still match `main`? | **Yes, for everything measured here.** `main` advanced 6 commits during the measurement and the only files it touched under `src/` are `combat/FloatingText.ts`, `ui/Runtime.ts`, `ui/vfx.css`; `git log 5cafd86..origin/main -- src/world src/core src/main.ts` is **empty**, so scene geometry, renderer setup, tier logic and viewport code in my bundle are byte-identical to current `main` | re-checked at write time rather than assumed |
| ceiling-rung run | `a3` = `ebccaa437718` (same `src/`; adds only the `C_all6` rung to the *scenario* file) | `build.sha` in `telemetry_a3.json` |
| served bundle | `index-CL1HlZJF.js`, asserted from the live DOM at **every** rung of every run | `asserts[].bundle`, `bundleOk` true at all 13 checkpoints |
| clock | wall-clock `rAF` timestamps around the game's own loop; **2 samples × 10 s per rung** | `__fpsTimes` from an `addInitScript` wrapper |
| where | **Daytona SwiftShader**, snapshot `wow-pt-warm-08007833a9`; sandboxes `35d2ad03…` (`a1`), `9e826963…` (`b1`), `50bde87d…` (`a3`) | `DAYTONA_SANDBOX_ID` injected by the harness; `basis` derived from it |
| tier | `minimal`, governor frozen — `quality.tier === 'minimal'` **and** `tierLock === true` read back at all 13 checkpoints | `asserts[].tier`, `tierOk` |
| pixel budget | drawing buffer **576×324 = 0.1866 Mpx** in every rung of every run; CSS 1280×720; `devicePixelRatio` 1 | `asserts[].buf`, `rungs[].effectiveMpx` is a single-valued set `{0.1866}` |
| pose | `teleport(0, 34)` + `aimAt(0, −10)`; player `(0, 0.3, 34)`, camera `(0, 3.67, 41.25)` — identical in **every** rung | `rungs[].pose_check` |
| admissible | `admissible_for_fps: true` on all three runs | computed from the runtime facts above, not declared |

**Three provenance rules this harness now enforces in code, because this project has been bitten by
all three:**

1. **`basis` is derived, not typed.** `tools/perf/ladder_2c.cjs` computes `build.env_kind` from
   `DAYTONA_SANDBOX_ID` (now injected by `tools/daytona/fleet.py` into every sandbox it creates), with
   a fallback on the pipeline's own upload path (`/app/scenario.cjs`). A host run therefore writes
   `basis: "LOCAL HOST — fps INADMISSIBLE"` and `admissible_for_fps: false` **by itself**;
   `mktable_2c.cjs` prints a WARNING instead of tabulating such an artifact. My own first smoke run
   did carry a hard-coded `"Daytona SwiftShader"` string while running on the host — the coordinator
   caught it; it is now structurally impossible.
2. **The SHA is stamped where it is knowable.** `fleet.py` runs `git rev-parse HEAD` /
   `git status --porcelain` on the source worktree **at tarball time** and injects
   `BUILD_SHA / BUILD_SHA_SHORT / BUILD_BRANCH / BUILD_DIRTY / BUILD_DIRTY_PATHS`. A hand-filled SHA
   in a matrix file goes stale the moment anyone commits — which is why `sha=UNKNOWN` recurs in this
   project's artifacts.
3. **Every rung re-asserts what it claims to hold.** Before each measurement window the harness reads
   back `quality.tier`, `tierLock`, `camera.far`, `canvas.width×height`, `devicePixelRatio` and the
   **served bundle filename**, and *throws* on mismatch. Reason: an earlier smoke run of this very
   script silently measured **another worktree's `vite preview` squatting on my chosen port**
   (different bundle, `tier: "full"`, `__PERF_CENSUS__` not even a function). Ports are asserted, not
   assumed; `EXPECTED_BUNDLE` is a matrix field.

**Pixel budget.** `?tier=minimal` locks the governor (`tierLock` read back `true`) and gives
`renderScale 0.55`; the `0.45` floor is applied with `renderer.setSize(576, 324, false)` — byte-for-byte
the call `Game.applyViewport()` makes internally — because **this build (`main`) has no `?scale` bench
seam**; that seam lives only on the `perf-render` lane branch. The framebuffer was re-locked and read
back at every rung and never drifted. `0.1866 Mpx` equals fleet-1's `renderScale 0.45` row, so the two
tables are at the same pixel budget.

## 2. Method — the ladder, and what the controls say

Single page, single boot, `?tier=minimal&nosave=1`, pose `abbey_exterior`, wall-clock `rAF` clock,
2 samples × 10 s per rung, 3.5 s settle after every toggle, and **two independent Daytona sandboxes
running the byte-identical ladder** (`a1`, `b1`) so a one-sandbox fluke cannot become a finding, plus
a third (`a3`) carrying the ceiling rung. Deltas are computed **within each replica against its own
baseline** and then averaged, so a replica-to-replica offset can never masquerade as an effect.

Each rung hides **one category from the baseline** (the previous rung is fully restored first, and
`restoredFromPrevRung` is recorded), so rungs are individually attributable and not confounded by
order — plus a cumulative **anchor** rung replicating the lane's R5, and a **ceiling** rung that hides
everything including the hero geometry.

Categories are addressed by **in-page selectors** (`name:formaProps`, `re:^abbey_\d+$`, …), never by
mesh indices, and each rung reports how many objects it actually flipped, counted under **both scene
roots** — `game.scene` and `game.world.scene` are different objects (`formaProps` is a sibling of the
world group), so traversing the wrong root would report 0 and a false null. `enforced = no` ⇒ the row
is `NOT-ENFORCEABLE`, not a 0 % result. No rung in the published table is unenforceable.

**The controls, which set the resolution of everything else:**

| control | result | reading |
|---|---|---|
| `R0b` drift control (hide nothing, again) | −0.12 fps, −3.7 ms | drift of this clock over a ~4-minute ladder |
| `N_small` negative control (hide one 8-triangle mesh) | −0.22 fps, −7.0 ms | the rig's own noise, measured on a removal that cannot help |
| replica spread on the identical ladder (baseline, 3 sandboxes) | 5.95 / 5.80 / 5.60 fps | ±0.18 fps around the mean |

⇒ **Honest noise band: ±0.25 fps / ±7 ms.** Effects smaller than that are "not resolvable", not
"zero". `Δ tris` carries roughly ±600 triangles of frame-to-frame noise (see `R0b` +578, `N_small`
+342), which is why every unit-cost below is quoted to two significant figures at most, and why no
claim is made from a Δ smaller than ~2 k triangles.

**Frame times are tick-quantised, and this is the single biggest caveat in this document.** Every
`p50` in all 27 rungs is an exact multiple of 16.7 ms — 5, 7, 11 or 12 rAF ticks — because headless
Chromium drives `requestAnimationFrame` on a 60 Hz cadence and SwiftShader renders on every *N*-th
tick. Near baseline the quantum is **one tick = 16.7 ms = 16 % of the frame**, so `p50` cannot resolve
small effects at all (nine rungs read exactly `183.3 ms`) and published fps values are mixtures of
tick buckets. Consequences, both handled: **(a)** I report **Δ ms of mean frame time (`1000/fps`)** as
the primary metric, because it averages over ~60–120 frames per sample and resolves sub-tick
differences; **(b)** no claim below rests on a Δ under the measured ±7 ms band.

## 3. The ladder

Mean over the runs listed in the "per run" column (2 runs for most rungs, 3 for `R0`/`C_dress`/
`C_terrain`/`C_abbey`, 1 for the ceiling). `Δ calls` / `Δ tris` are **measured `renderer.info`
deltas for the frame**, not structural sums: structural sums include triangles never in the frustum,
and conflating the two is how "40 k triangles removed" becomes unverifiable. Structural counts are
given alongside precisely so the two can be told apart (e.g. `dressing`: 40,150 structural vs
31,482 rasterised ⇒ 21 % of it was already outside the frustum).

| rung | enforced | drawables hidden | struct. tris | Δ calls | Δ tris (rasterised) | Δ layers/px | frame ms (fps) per run | **Δ ms saved** | **Δ fps** | p95 | %>250 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `R0` baseline | — | 0 | 0 | +0.0 | +0 | +0.00 | 168 (5.95) / 179 (5.60) / 172 (5.80) | *baseline* | *baseline* | 200 | 0.6 |
| `C_dress` −dressing (25 drawables: trees, rocks, cards) | yes | 25 | 40,150 | −4.0 | **−31,482** | −1.35 | 130 (7.70) / 138 (7.25) / 127 (7.90) | **+41.6** | **+1.83** | 183 | 0.0 |
| `C_terrain` −terrain (the ground mesh, 1 call) | yes | 1 | 28,800 | +0.0 | **−28,601** | +0.00 | 149 (6.70) / 159 (6.30) / 142 (7.05) | **+23.1** | **+0.90** | 200 | 0.0 |
| `C_abbey` −every `abbey_*` merged hero chunk (17) | yes | 17 | 8,858 | −10.3 | −7,925 | **−7.93** | 155 (6.45) / 154 (6.50) / 149 (6.70) | **+20.3** | **+0.77** | 200 | 0.0 |
| `C_allbg` **ANCHOR** = lane's R5 (sky+river+dressing+forma) | yes | 133 | 52,820 | −79.0 | −42,141 | −4.60 | 122 (8.20) / 129 (7.75) | **+47.8** | **+2.20** | 183 | 0.0 |
| `C_forma` −formaProps (53 drawables on `game.scene`) | yes | 53 | 6,804 | −31.0 | −4,866 | −0.04 | 164 (6.10) / 171 (5.85) | +5.9 | +0.20 | 200 | 0.0 |
| `C_river` −river/water/falls/foam (animated, transparent) | yes | 54 | 5,398 | −32.5 | −3,759 | −2.21 | 164 (6.10) / 174 (5.75) | +4.4 | +0.15 | 200 | 0.0 |
| `C_sky` −skyDome (1 mesh, 468 tris, 100 % of frame) | yes | 1 | 468 | −9.5 | −1,588 | −1.00 | 167 (6.00) / 179 (5.60) | +0.7 | +0.02 | 200 | 0.0 |
| `C_banks` −`bankDressing_0/1` (named full-frame in fleet-1) | yes | 2 | 1,200 | +0.5 | −849 | −2.00 | 168 (5.95) / 182 (5.50) | −1.6 | −0.05 | 200 | 0.0 |
| `N_small` **NEGATIVE control** — one 8-tri `abbey_*` mesh | yes | 1 | 8 | +1.5 | +342 | −0.04 | 175 (5.70) / 185 (5.40) | −7.0 | −0.22 | 200 | 0.0 |
| `R0b` **DRIFT control** — hide nothing, again | — | 0 | 0 | +3.0 | +578 | +0.00 | 174 (5.75) / 180 (5.55) | −3.7 | −0.12 | 200 | 0.0 |
| `C_all6` **CEILING** — all seven categories, hero included | yes | 153 | 91,662 | −92.0 | **−79,296** | **−12.53** | 61 (16.50) | **+111.8** | **+10.70** | 100 | 0.0 |

Baseline for all of this: 407–422 draw calls, 124.7 k–126.8 k triangles, **14.72 layers/px**,
173.0 ms mean frame (5.78 fps), at 0.1866 Mpx.

### 3.1 Marginal cost per category

| category | Δ ms saved | share of the 173 ms frame | cost per unit removed |
|---|---|---|---|
| `C_dress` | **+41.6 ms** | **24.0 %** | ≈1.3 ms per 1 k tris; ≈31 ms per layer/px; **+41.6 ms for only 4 calls** |
| `C_terrain` | **+23.1 ms** | 13.4 % | ≈0.81 ms per 1 k tris; **23 ms for 0 calls** |
| `C_abbey` | **+20.3 ms** | 11.7 % | ≈2.4 ms per 1 k tris; ≈2.6 ms per layer/px |
| `C_forma` | +5.9 ms | 3.4 % | ≈1.2 ms per 1 k tris; **5.9 ms for 31 calls** |
| `C_river` | +4.4 ms | 2.5 % | ≈1.2 ms per 1 k tris; ≈2.0 ms per layer/px; 4.4 ms for 32 calls |
| `C_sky` | +0.7 ms | 0.4 % | inside the noise band despite covering 100 % of the frame |
| `C_banks` | −1.6 ms | −0.9 % | inside the noise band |

Read the last column as the headline of this section: **the three biggest wins cost 4, 0 and 14 draw
calls; the two rungs that removed 31 and 32 draw calls bought 5.9 and 4.4 ms.** Cost per draw call is
0.14–0.20 ms where a call can be isolated at all. Draw-call count is not the lever at 0.19 Mpx in
SwiftShader; **triangles submitted per frame is.**

### 3.2 A fitted cost model (25 rungs, 3 sandboxes, one scene)

Regressing mean frame ms on the three quantities the ladder moves:

```
frame_ms ≈ 10.2  +  1.125 × (triangles/1000)  +  1.84 × (layers/px)      R² = 0.947, max resid 14 ms
                    (draw-call coefficient −0.007 ms/call ≈ 0 and it adds nothing: R² 0.905 → 0.910)
drop the extreme ceiling rung and re-fit (10 rungs ≤ 125 k tris):
frame_ms ≈ 19.4  +  1.085 × (triangles/1000)  +  1.64 × (layers/px)      R² = 0.885, max resid 14 ms
```

Decomposed at the baseline (125 k tris, 14.72 layers/px, 173 ms):

| term | ms | share of the frame |
|---|---|---|
| triangles submitted (125 k) | ≈ 140 | **≈ 81 %** |
| overdraw (14.72 layers/px) | ≈ 27 | **≈ 16 %** |
| fixed frame cost (clear, post, compositing, rAF) | ≈ 10 | ≈ 6 % |
| draw calls (≈ 410) | ≈ 0 | not separable in the 320–422 range I could reach |

Single-factor fits agree about which term matters: triangles alone `R² = 0.905`; layers alone
`R² = 0.390`; calls alone `R² = 0.431` (and the calls fit is only identifying the tris/calls
correlation that happens to exist in this narrow range).

**Two cautions, stated so the model is not over-sold.** (i) It is a **SwiftShader** model at
0.1866 Mpx. On a real GPU, triangles are comparatively cheaper and fill relatively more expensive, so
the 81/16 split is a statement about the benchmark this project actually scores itself on, not about a
GTX card. (ii) The draw-call coefficient is not "draw calls are free" — every rung sits in 320–422
calls, a range too narrow to resolve a ~0.1 ms/call effect. What *is* measured is that **within that
range, removing 31 calls bought 5.9 ms while removing 4 calls bought 41.6 ms**, which is fatal to any
"our 410 calls are the problem" framing at this pixel budget.

### 3.3 Reconciliation against the lane's published B42 baseline

| metric | mine (a1 / b1 / a3) | lane's B42 @ 0.45 | verdict |
|---|---|---|---|
| draw calls, baseline | 407 / 422 / 412 | ~410 | **same scene** |
| triangles, baseline | 124,702 / 126,800 / 125,394 | ~125,850 | **same scene** |
| layers/px, baseline | 14.72 / 14.72 / 14.72 | 13.71 | +1.01 layer — a census/pose difference, worth ≈ +1.9 ms (≈ 0.06 fps) by the fit; not the explanation |
| fps, baseline | 5.95 / 5.60 / 5.80 (mean 5.78) | 6.4 | **0.6 fps low — but inside my own cross-sandbox spread** (±0.18) plus tick quantisation; the lane's 6.4 sits at ~9.4 ticks/frame, mine at ~10.3 |
| anchor gain | **+2.20 fps** | **+2.8 fps** | same direction, same mechanism, 79 % of the magnitude |

**Reconciliation, honestly stated:** the *geometry submitted* reconciles exactly (calls within 3 %,
triangles within 1 %), so the two rigs are measuring the same scene at the same pixel budget. The
*fps offset* does not reconcile to better than 0.6 fps, and I can show it is not a scene difference:
two sandboxes running my byte-identical ladder disagree by 0.35 fps at baseline, and the ladder's own
controls drift 0.12–0.22 fps. A single 2-sample rung on this clock lands in whichever 16.7 ms tick
bucket it happens to land in, and the lane published exactly that. **The lane's 6.4 is plausible
inside my distribution's tail; my 5.78 is the mean of three.** The material disagreement is only the
gain size (2.20 vs 2.8), and the ceiling rung shows the mechanism is stronger than either: the same
41.6 ms is worth 1.83 fps at my baseline and ~2.8 fps once the baseline is pushed into a faster tick
bucket. Treat all lane-published fps rows as **±0.3**, and prefer ms where ms exists.

## 4. The answer

### 4.1 Framing: this ladder is a diagnostic, not a shopping list

Almost every rung here deletes something the player can see. §5 measures how much of the framebuffer
each removal actually changed, so "invisible" is a number rather than an argument. A positive Δfps is
therefore a statement about **where the milliseconds live**, not an automatically shippable win.

The cost-free half of the question ("delete what the player cannot see") was declared dead by B42 at
−0.3 … +0.1 fps. This ladder finds that verdict was reached at a **resolution below its own noise
floor**: 1–4 layers/px × 1.84 ms/layer = 2–7 ms, i.e. inside the ±7 ms band that the drift and
negative controls measure on *this* clock. The right-sized invisible removal is the **whole**
background group, and it is the single biggest win in the table (§5).

### 4.2 The decomposition, as a sum (all in ms/frame)

| component of the anchor | Δ ms | % of the anchor's 47.8 ms |
|---|---|---|
| `dressing` | **+41.6** | **87 %** |
| `formaProps` | +5.9 | 12 % |
| `river` | +4.4 | 9 % |
| `skyDome` | +0.7 | 1 % |
| sum of the four parts | +52.6 | **110 % of the whole** |
| measured in one rung (`C_allbg`) | **+47.8** | 100 % |

In fps the parts are almost exactly additive (0.20 + 0.15 + 0.02 + 1.83 = 2.20 = the anchor's 2.20);
in ms they overshoot by 10 %, i.e. mild sub-additivity — these categories share pixels and the tick
quantisation rounds the fast end. **Conclusion: one category, `dressing`, is the R5 gain.** Nothing
else in R5 is above the noise floor.

And the two categories the lane actually named: `abbey_*` **+20.3 ms**, `terrain` **+23.1 ms** — each
independently as large as R5's entire gain, and **R5 never touched either.**

### 4.3 The gate, tested against the decomposition

The gate asked whether cutting full-frame coverage from 13.71 to ~4 layers/px buys **≥ 10 fps**.
Three independent ways to answer it, all on this rig:

1. **Measured, largest pure-coverage cut available:** `C_abbey` removes 7.93 of 14.72 layers/px
   (more than half the frame's overdraw, taking the frame to 6.79 — already below the gate's 4-layer
   target for the covered part of the screen) and returns **+0.77 fps / +20.3 ms**.
2. **Measured, closest composite:** the only rung that reaches single-digit coverage is the ceiling
   (2.19 layers/px) and it reaches it by also removing 79 k triangles — **16.5 fps, but with 76 % of
   the pixels changed.** There is no rung that gets coverage to ~4 while keeping the world.
3. **Fitted model, held-geometry counterfactual:** `173 ms − (14.72 − 4.00) × 1.84 ms = 153 ms`
   ⇒ **6.5 fps** (Δ +0.7 fps). To reach 100 ms (10 fps) at 4 layers/px you need **73 k triangles**,
   i.e. −52 k = **−42 % of the scene's triangle throughput**.

**Answer: NO.** Coverage is ~16 % of the frame; even deleting *all* of it (physically impossible while
the Abbey is drawn) is worth ~27 ms ≈ +1.1 fps here. **≥ 10 fps at the Abbey is a triangle-volume
problem, not an overdraw problem.** The 13.71-layers number was real and it was the wrong number to
optimise: 125 k triangles/frame at 0.19 Mpx is the thing that costs 81 % of the frame.

### 4.4 What this changes about the published sentence

The README currently carries: *the residual is the hero chunks themselves + terrain fill.*

- **True, but incomplete in a way that hides the actionable part.** `abbey_*` (+20.3 ms, 11.7 % of the
  frame) and `terrain` (+23.1 ms, 13.4 %) are real cost centres of the size the sentence implies.
- **Wrong as an explanation of R5's gain.** R5's +2.2 fps is 87 % the `dressing` group's triangles —
  neither hero chunks nor terrain.
- **The sentence that survives measurement** is the one at the top of this document: the removable
  cost is *background triangle volume*, the irreducible-looking cost is *hero + ground triangle
  volume*, and draw calls and overdraw are both minor terms at this pixel budget.

### 4.7 Reconciling with what `main` published while I was measuring

While this ladder was running, `main` landed **B42 FINAL** (commit `b1af2db`), which already names my
finding: *removing the whole dressing group changes draw calls by ~nothing (−16…+5) yet returns
77–78 % of the entire removable gain (+1.65…+2.1 fps) because it is ~31 000 large alpha-tested
triangles — so the operative cost is FILL (triangles rasterised per pixel), not draw calls.*

My three runs agree with that on every countable point, and add three things plus one qualification:

| published in B42 FINAL | my data | status |
|---|---|---|
| dressing Δcalls ~nothing (−16…+5) | −4.0 (mean of 3 runs), −5.5 (a1/b1 only) | **confirmed** |
| dressing = 77–78 % of the removable gain | 75 % of Δ tris, **87 % of Δ ms**, 77 % of Δ fps | **confirmed** (three denominators, all agree it is the bulk) |
| +1.65…+2.1 fps | +1.70 (a1) / +1.83 (mean) / +2.10 (a3) | **confirmed** |
| noise band 0.2–0.3 fps | ±0.25 fps / ±7 ms from two independent controls | **confirmed** |
| "categories overlap so shares cannot be summed; decisive pair reads 56 % in one run, 74 % in the other" | my decisive pair = 76 % of the anchor in Δfps, 91 % in Δms; per-run spread brackets their 56–74 % | **consistent, and the same warning** — see §4.5 for why the denominator itself is the weak point |

**What is new here:** (i) the **ceiling rung** (+10.70 fps, 76 % of pixels changed) which converts
"is 10 fps even reachable?" from an argument into a measurement; (ii) the **fitted cost model**
(§3.2) which puts a number on the two terms — triangles submitted ≈ 81 % of the frame, overdraw
≈ 16 %, draw calls not separable — and thereby answers the ≥ 10 fps gate as **NO** for coverage-only
work; (iii) the **pixel-diff evidence** (§5) that the anchor removal changes **3.33 %** of the
framebuffer against a 1.55 % noise floor, which is what turns "the forest is the expensive cheap
geometry" from a naming exercise into a bounded, shippable culling budget.

**The one qualification I would put on the published wording.** "The operative cost is FILL (triangles
rasterised per pixel)" is right that it is *rasterisation of triangles* and not draw calls — my data
cannot separate those two words, because in this ladder the number of triangles and their rasterised
area move together (r = 1 in every rung that mattered). What my data *does* separate cleanly is
**rasterised triangle cost from coverage/overdraw**: the sky dome is 1 mesh covering 100 % of the frame
at 1 full layer/px and is worth **+0.7 ms**, while the dressing group covering 3.3 % of the pixels is
worth **+41.6 ms**. So if "FILL" is read as *overdraw / layers per pixel*, it is wrong by roughly 60×;
if it is read as *the pixel area of the triangles actually rasterised* (large alpha-blended cards,
mostly hidden behind the Abbey and the ground at this pose), it is exactly right — and the §3.2 model's
1.13 ms per 1 k triangles is the coefficient to use. I would write the sentence with the second
reading spelled out, because the first reading is the framing this whole exercise just retired.

### 4.5 What the falsifier says

Pre-registered: *if Abbey chunks + terrain together explain **less than ~60 %** of the anchor's gain,
the residual is distributed and the "hero chunks + terrain fill" sentence must not ship.*

- Literal test: (+20.3 + +23.1) / +47.8 = **91 %** in ms, **76 %** in fps ⇒ **passes the letter.**
- **But the test as written cannot fail meaningfully**, and I flag that rather than bank the pass:
  Abbey and terrain are *disjoint* from the anchor's contents, so their "share of the anchor" is a
  ratio of two unrelated quantities — two rungs that remove different geometry happen to be worth
  about as much as the rung that removes R5's geometry. A falsifier whose truth condition is satisfied
  by unrelated rungs is not a falsifier.
- **The falsifier that does discriminate**, on this data: *share of the total frame.* `abbey +
  terrain = 25 %`, `dressing = 24 %`, `forma + river + sky + banks = 5 %`, `explained by the fit =
  ~95 %`, `unexplained fixed cost = 6 %`. On that test the residual is **not** distributed — it is
  concentrated in three named groups that together are 49 % of the frame — and the sentence's error is
  one of **omission**, not of attribution.

### 4.6 The ceiling rung, and what it licenses

`C_all6` hides all seven categories (153 drawables, −79,296 rasterised triangles, −12.53 layers/px,
−92 calls): **61 ms / 16.50 fps, +10.70 fps.** Its pixels change in **76 %** of the frame. It is not
a proposal; it is the upper bound of the category "delete geometry", and it says two useful things:

1. **10 fps at the Abbey is reachable in SwiftShader at 0.19 Mpx** — so the target is not physically
   out of reach and cannot be closed as "impossible on this clock". The frame's floor with almost
   nothing drawn is ~60 ms, of which ~10 ms is fixed cost the scene cannot remove.
2. **The gap between the ceiling (+10.7) and the sum of individually-attributable parts (+4.2 for the
   three largest) is super-additivity**: removing geometry helps more than the parts, because the
   per-triangle term multiplies the total. That is why *shrinking* the expensive groups (cheaper
   trees, a lower-poly Abbey shell, a coarser ground mesh) is worth more than the sum of the same
   category's whole-group numbers, and it is the argument for the geometry-reduction work the
   `perf-render` lane is doing — not for deletion.

## 5. Was the removed geometry visible? (pixel evidence, not opinion)

`tools/perf/visibility_2c.cjs` diffs each rung's full-resolution screenshot against the baseline
screenshot of the same pose and counts pixels that moved by more than 8/255 on any channel. The
**replica-to-replica control pair** (two different sandboxes, same pose, same boot, same build) moves
**1.55 %** of pixels on its own — mobs walk, particles animate, water moves — so 1.55 % is where
"nothing changed" sits, not 0 %.

| rung vs its own baseline | framebuffer changed | mean Δ per pixel | verdict |
|---|---|---|---|
| `C_allbg` (the anchor: sky+river+dressing+forma) | **3.33 %** | 1.51 | **essentially invisible at the hero pose** — only 1.8 % above the noise floor |
| `C_abbey` | 27.97 % | 17.40 | clearly visible (upper 64 % of the frame) — not shippable |
| `C_terrain` | 47.71 % | 77.00 | clearly visible (the whole ground plane) — not shippable |
| `C_all6` (ceiling) | 76.09 % | 85.6 | obviously not shippable |
| `b1_R0` vs `a1_R0` (control) | 1.55 % | 0.67 | the floor |

Montages and diff masks: `playtests/perf2c/pair_*.png`, `playtests/perf2c/diffmask_*.png`, full-size
frames in `playtests/perf2c/shots/` (`a1_`, `b1_`, `a3_` prefixed `R0`, `C_abbey`, `C_terrain`,
`C_allbg`, `C_all6`).

**The consequence, and it is the one worth acting on:** hiding the whole background group costs the
player **3.3 % of the framebuffer** and buys **47.8 ms (28 % of the frame)**, of which the `dressing`
group alone is 41.6 ms. The reason is that 31.5 k triangles are being submitted every frame for
geometry that ends up behind the Abbey and behind the ground from this pose — three.js frustum culling
is already on (it drops ~21 % of the group's structural triangles), but nothing drops what is
*in-frustum and occluded*, and SwiftShader gives no free early-Z rescue for it. The shippable form of
this win is therefore **not** "delete the trees" — it is **distance/occlusion culling or a cheap LOD
for the background group** (`World.ts` `dressing`), with a measured budget of **−41.6 ms / +1.8 fps**
at the hero pose and a measured visual cost of ≈3 % of pixels **at that pose only**.

## 6. `UNMEASURED`

1. **Pose dependence.** Everything above is `abbey_exterior`, one heading, one boot. Whether the
   `dressing` group is nearly as invisible from the forest road, Northshire's other hero views, or
   during a turn-around, is unmeasured — so §5's 3.3 % must not be quoted as a global invisibility.
2. **Real-GPU cost model.** The 81 %/16 %/6 % split is SwiftShader at 0.1866 Mpx. No NVIDIA GPU
   measurement exists for any number in this document, and the split will move on hardware.
3. **`EXT_disjoint_timer_query_webgl2` is present in these sandboxes** (`gpuTimerExt: true` was
   reported by the probe) and **I did not use it**: per-category GPU timestamps would have replaced
   whole-frame deltas with direct attribution. Every figure here is still a whole-frame difference.
4. **`?scale` / `?nodress` code seams do not exist on `main`**, so the pixel budget was locked from
   the console with the same `renderer.setSize` call the engine uses. Faithful, but it is a console
   lock, not a product seam; it cannot be regression-tested from CI without adding one.
5. **Shipment cost, not just savings.** All three big rungs delete geometry that ships. The cost of
   *cheaper* substitutes (an LOD tree mesh, a lower-poly Abbey shell, a coarser terrain grid) is
   unmeasured — the ceiling rung's super-additivity (§4.6) suggests it is favourable, and that is a
   prediction, not a result.
6. **`C_forma`/`C_river`/`C_sky`/`C_banks` are individually unresolvable** (all ≤ 5.9 ms against a
   ±7 ms band). Their sum being 52.6 − 41.6 = 11 ms is consistent with "each ~2–4 ms", but I cannot
   rank the four against each other, and I am not ranking them.
7. **The census' own definition.** `layers/px` is the project's CPU ray-grid census
   (`__PERF_CENSUS__`), not a GPU measurement; `Δ layers` for `C_terrain` is 0.00 while 28.6 k
   triangles and 23 ms really do disappear, which means the grid's rays fall through the missing
   ground onto something else (the sky dome's far side is the likely candidate) and the metric
   under-reports what a hidden ground plane saves. Treat `layers/px` as an indicator for coverage
   *changes*, not as a cost estimator for hidden geometry.
8. **Tick quantisation is not fixed, only characterised.** A bench clock that renders continuously
   (no rAF gating) would resolve one-eighth of what this one can. Nobody has built it.
9. **The `p95 = 200 ms` ceiling.** Most rungs report p95 exactly 200 ms, i.e. the slow tail is
   compressed by the clock's own sampling; true baseline tail latency is *worse* than published, which
   makes every Δ fps here **conservative**, not inflated.
10. **`R0b`/`N_small` show a mild systematic downward drift** (−3.7 ms and −7.0 ms for rungs that come
    late in the ladder), i.e. this clock gets *slower*, not faster, as a sandbox ages. Late rungs are
    therefore biased against showing gains — again conservative.

## 7. Cloud hygiene

Both fleets ended with the pipeline's own line, and a third independent `v0.list()` reconcile agrees:

```
[fleet] TEARDOWN VERIFIED: 0 of our sandboxes alive (org total alive: 0)     # a1+b1 run
[fleet] TEARDOWN VERIFIED: 0 of our sandboxes alive (org total alive: 0)     # a3 run
```

Six sandboxes were created in total across the task (`p2c-a1`/`p2c-b1` twice, `p2c-a3` once); all are
gone, none left running, and the org-wide alive count returned to 0.

**The incident that cost a run, recorded because it is the kind of thing that must not be repeated:**
the first attempt (`p2c-a1`/`p2c-b1`, warm-booted at 20:48) was deleted **at t+66 s by my own hygiene
script**. `tools/daytona/reconcile_daytona_2c.py` found stragglers by name prefix and, as originally
written, deleted what it found. An in-flight sandbox is indistinguishable from a straggler on that
test, so the sweep killed both live measurement sandboxes mid-ladder and the first attempt produced no
artifact. Consequences:

* no orphan was created by it — those two sandboxes were destroyed, and the reconciles above are
  clean;
* the script is now **report-only unless `--delete` is passed**, and carries an in-file warning that
  it must never be run while a fleet is in flight;
* the retry used the identical matrix and is the single clean attempt behind every number here.

## 8. Reproduce

```sh
cd "$(git rev-parse --show-toplevel)"
node --check tools/perf/ladder_2c.cjs
source /root/.daytona_env
python3 tools/daytona/fleet.py \
  --matrix tools/daytona/matrix/perf2c_ladder.json \
  --out /tmp/opencode/perf2c \
  --warm-snapshot wow-pt-warm-08007833a9 --parallel 2 --budget 12m
python3 tools/daytona/fleet.py \
  --matrix tools/daytona/matrix/perf2c_ceiling.json \
  --out /tmp/opencode/perf2c \
  --warm-snapshot wow-pt-warm-08007833a9 --parallel 1 --budget 9m
node tools/perf/mktable_2c.cjs /tmp/opencode/perf2c/a1/artifacts/telemetry.json \
                              /tmp/opencode/perf2c/b1/artifacts/telemetry.json
python3 - <<'PY'   # the ms-metric ladder table used in §3
# see docs/PERF_OVERDRAW_KILLCURE.md §3; artifacts are committed under playtests/perf2c/
PY
node tools/perf/visibility_2c.cjs playtests/perf2c/shots/a1_R0.png \
     playtests/perf2c/shots/a1_C_allbg.png playtests/perf2c/shots/a1_C_abbey.png
python3 tools/daytona/reconcile_daytona_2c.py /tmp/opencode/perf2c/results.json   # report-only
```

Two sandboxes, one ladder, ~5 min each. `EXPECTED_BUNDLE` stops a future run from measuring some other
worktree's preview server; `BUILD_SHA` is injected by the fleet from git, so it cannot go stale.
Artifacts: `playtests/perf2c/telemetry_{a1,b1,a3}.json`.
