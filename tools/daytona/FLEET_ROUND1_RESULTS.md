# Daytona FLEET — Round 1 results (v0.1-playable merge-gate FPS data)

**Run by:** Implementer FL1 · **Source under test:** `v0.1-playable` (`838b701`),
exported with `git archive` (never the live host tree, so host `node_modules`/`dist`
drift cannot flatter the result) · **Fleet:** 3 scenarios × 3 warm Daytona sandboxes,
4c/8G/10G, SwiftShader.

## 1. HEADLINE — the SwiftShader merge gate **FAILS**

`worst_sample_fps = 2.1` against the `>= 10` threshold. **5× short.**
Reproduced across two independent fleet runs to ±0.1 fps.

### FPS at the canonical 1280×720 (20 s rAF-counted samples)

| sample | run 1 fps | run 2 fps | p50 frame ms | p95 ms | worst ms | moved (proof) |
|---|---|---|---|---|---|---|
| idle `/` | **2.1** | **2.2** | 483 | 567 | 967 | 0 m, `anim=idle` |
| idle `?perf=1` | **2.7** | **2.7** | 383–400 | 417 | 450 | 0 m, `anim=idle` |
| walk W `/` | **2.2** | **2.3** | 400–483 | 500 | 583 | 22.9 / 24.4 m, `anim=walk` |
| walk W `?perf=1` | **2.6** | **2.6** | 400 | 400 | 417 | 27.0 m, `anim=walk` |

Third run, same sandbox type, framebuffer cut to 640×360 (0.23 Mpix vs 0.92 Mpix):

| sample | 360p fps | p50 ms | fps/Mpix | moved |
|---|---|---|---|---|
| idle `/` | 3.8 | 283 | 16.7 | 0 m |
| idle `?perf=1` | 4.2 | 217 | 18.2 | 0 m |
| walk W `/` | 3.6 | 283 | 15.8 | 38.0 m |
| walk W `?perf=1` | 4.0 | 233 | 17.3 | 41.6 m |

Independent cross-check: `walk_check` (a different harness, 10 s walk) measured
**2.0 fps in both runs** — agrees with `fps_bench`'s 2.2–2.3, so the number is not
a harness artifact.

## 2. What the numbers say (three findings, ranked by how much they cost us)

### 2a. The build is NOT fill-rate bound — render scaling cannot rescue the gate
This is the finding that decides the fix. Cutting the framebuffer **4×** (720p → 360p)
bought only **1.54–1.73×**, not 4×:

* marginal raster cost ≈ (483 − 283) ms / (0.92 − 0.23) Mpix ≈ **294 ms/Mpix**
* therefore fixed per-frame cost ≈ 283 − 0.23 × 294 ≈ **215 ms/frame**
* a hypothetical **zero-pixel** frame would still run at ~**4.6 fps** — *below the gate*

So `?perf=1`'s 0.85 render scale (and any amount more of it) hits a ceiling around
4–5 fps. To reach 10 fps (100 ms/frame) the **fixed** cost must fall from ~215 ms to
~30 ms — a **~7× cut in per-frame CPU/geometry work**, not in pixels. Look at draw
calls, the instanced forest re-composition, per-frame matrix work, nameplate/UI DOM
churn and scene traversal — not at resolution. Whoever spends a round on render
scaling will spend it for ~1.6× and still fail.

### 2b. `?perf=1` works, but is not the lever
Directionally consistent across four conditions: **+23–29 % idle, +15–18 % walk**,
worst-case frame time cut from 967 ms to 450 ms. Real, cheap, keep it — but it moves
2.1 → 2.7, and the gate is 10.

### 2c. Walking is free — the cost is the static scene
`walk_load_delta` = **+0.1 fps** (noise) between idle and walking. Player animation,
avatar and movement logic are NOT the problem; rendering Northshire is. Do not spend
optimisation effort on the avatar.

### 2d. Bug in merged `src/`: the SwiftShader auto-quality governor is dead code
`Game.ts::sampleFps` clamps `dt = Math.min(0.1, …)`, so every sample's `1/dt` is
**≥ 10** and the 60-frame average can never fall below 10 — but the governor that
sheds detail fires on `avg < 9`. **It can never fire.** Observed directly: at a real
2.1 fps the game reported `fps: 60` (window not yet full) then exactly `10`/`11`, and
`walk_check` recorded `quality_after: {grass: true, lowFx: false}` while rAF measured
2 fps. The game believes it is fine precisely when it is worst. Fix is one line (derive
fps from unclamped time, or compare `dt > 1/9`), and until then the fallback that was
designed to save SwiftShader silently never runs.
Secondary nit: `window.__northshire.version` says `0.1.0-skeleton` while
`__WOW_DEBUG__().version` says `0.1.0-gameplay-3b` — stale string, confusing in reports.

## 3. Fleet operations

| run | scenarios | wall | result | teardown |
|---|---|---|---|---|
| round1 | boot + fps + walk | **132.2 s** | 3/3 ok, exit 0 | verified=false *(false negative — see below)* |
| round1b | boot + fps + walk | **131.8 s** | 3/3 ok, exit 0 | **verified=true** (polled 5.3 s, 2 `list()` calls, org alive 0) |
| probe360 | fps @360p ×1 | **120.8 s** | 1/1 ok, exit 0 | **verified=true** |

Per-phase timings on a **warm** sandbox (the whole point of the warm snapshot):
`create 2.1s · priv 0.4s · upload 0.2s · apt 0.0s (skipped) · install 2.2s ·
build 1.7–2.6s · preview 2.1s · scenario 15.3s boot / 30.4s walk / 121.8s fps ·
download 0.2–0.4s`. Cold create was ~74 s + ~150 s apt, so warm is what makes a
fleet-of-3 cost ~2 minutes instead of ~10.

**Teardown:** verified by `list()`, not assumed — `teardown.verified == true` and
`total_alive: 0` on the final state of every run. Run 1 reported `verified: false`
for sandboxes that *were* genuinely deleted: Daytona's delete is asynchronous, so a
single immediate `list()` still showed one sandbox mid-destruction. Fixed by polling
`list()` until our ids disappear and only counting `STARTED`/`STARTING` as a leak
(commit `152a462`). A sandbox whose own teardown deleted it is also no longer
re-deleted by the sweep, which was printing an alarming `delete failed: Sandbox state
change in progress` on a clean run.

## 4. Reproduce

```bash
source /root/.daytona_env          # $DAYTONA_KEY is read from here, never printed
cd tools/daytona

# frozen source = git ARCHIVE of the tag (195 KB tarball; docs/ left out on purpose)
mkdir -p /tmp/opencode/v01src
git -C /workspace/wow-northshire-agentic archive v0.1-playable \
    index.html package.json package-lock.json src tsconfig.json vite.config.ts \
    | tar -x -C /tmp/opencode/v01src

python3 fleet.py --matrix matrix/round1.yaml --src /tmp/opencode/v01src \
    --out /tmp/opencode/fleet/round1 --warm-snapshot wow-pt-warm-08007833a9 --budget 22m

# the fill-rate diagnostic (why render scaling is not the answer)
echo '[{"name":"fl-fps-360","scenario":"fps_bench","out":"fps360","budget":"12m",
       "scenario_timeout":420,"env":{"FPS_VIEWPORT":"640x360","FPS_SECONDS":"20"}}]' \
  | python3 fleet.py --matrix - --src /tmp/opencode/v01src \
      --out /tmp/opencode/fleet/probe360 --warm-snapshot wow-pt-warm-08007833a9
```

Artifacts land in `<out>/{boot,fps,walk}/artifacts/` — screenshots + `telemetry.json`,
plus `<out>/results.json` for the whole fleet. The boot/walk/fps screenshots are real
rendered frames (Abbey + rose window + Stormwind banners + HUD + Deputy Willem's `!`),
not black canvases.

## 5. Next round

`matrix/round1.yaml` carries a ready-to-paste **combat** entry and the exact
`combat_drive.cjs` spec, deliberately deferred until GV1 lands: combat fps (nameplates
+ damage numbers + vfx + enemy AI) is a *different* threshold question and must not be
averaged into the idle/walk gate. Given §2a, the highest-value round-2 measurement is a
`__WOW_DEBUG__`-readable **draw-call / geometry count**, so the fixed 215 ms can be
attributed instead of guessed at.
