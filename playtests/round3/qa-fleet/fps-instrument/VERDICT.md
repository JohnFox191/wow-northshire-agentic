# fps-instrument VERDICT — does the Abbey FPS fleet's adaptive row measure the game or its host?

**Verdict: `INSTRUMENT OK` — adaptive fps IS the game's cost (on this rig). The 5 Hz frame-supply
hypothesis is refuted.** Measured 2026-12-06T00:03–00:20Z, Daytona warm-snapshot sandbox class
(4 CPU / 8 GiB, SwiftShader), chromium 156.0.8078.129, `ANGLE (Google, Vulkan 1.3.0 (SwiftShader
Device (Subzero)), SwiftShader driver)`. Game rows: own dist of `origin/main@919997c` content,
served bundle `assets/index-DOnJtSf1.js`, `served_assert.match=true` both rows
(`wave_runner.log` ×2; recovery provenance in `recovery.json`). Empty-page control is
`raf_control.html` written at runtime into the sandbox's `/app/dist` (never the repo).
Per-frame deltas are KEPT here — the gap that made the 54-row table unreadable is closed
(`clock_a_raf.deltas_ms` in both telemetry files).

## Control

Empty page (rAF counter only, no DOM work, no WebGL), CSS 1280×720, served from the same dist dir
and port as the game rows, 60 s sample per launch, `qa3-fpschk-rafctl`.

| arm | protocol stamp | n | min | p50 | p95 | max | fps | %<183 ms | %195–205 |
|---|---|---|---|---|---|---|---|---|---|
| empty-page-canonical (7 fleet args) | `qa-fleet/1` | 3603 | 16.5 | **16.7** | **16.8** | 16.8 | 60.0 | 100% | 0% |
| empty-page-unthrottled (+`--disable-frame-rate-limit --disable-gpu-vsync --bursting-rate-limit=120`) | `qa-fleet/1+args-3f5f1786` | 3452 | 16.7 | 17.4 | 17.6 | 19.1 | 57.5 | 100% | 0% |

**The rAF supply on this sandbox class runs at a clean 60 Hz.** There is no 5 Hz cap: nothing is
near 200 ms, and the histogram is two buckets wide (`10–16.7`: 2354, `16.7–20`: 1249). The
unthrottle flags do NOT uncap anything — the supply was never capped — and they slightly degrade
pacing (p50 +0.7 ms, max 19.1). If the adaptive rows had been supply-bound, this page would sit at
200.0 ms p50. It does not.

## Three clocks

Same build, same Abbey plaza pose (`teleport(0,22) aimAt(0,-2)`), one window per arm, all arms
launched with the canonical 7 args (`qa-fleet/1`), `qa3-fpschk-3clocks`. (a) = rAF-timestamp deltas
(what the fleet's fps/p50/p95 measure); (b) = wall work inside each rAF callback (the game's whole
loop body) + the governor's own fps read; (c) = wall time inside `renderer.render` (submission).
`EXT_disjoint_timer_query_webgl2` IS exposed by this SwiftShader (avail=true, 30 exts) — future
GPU-side attribution needs no new flag, only use.

| arm | (a) rAF min/p50/p95/max | (a) histogram ms | (b) work p50/p95 | (c) render p50/p95 | gov fps | fps | Mpix | last-frame tris_k |
|---|---|---|---|---|---|---|---|---|
| adaptive_default | 116.6 / **200.0** / 200.1 / 283.2 | 100–183:17, 183–200:30, 200–217:107, 217–300:3 | 4.2 / 5.6 ms | 2.8 / 3.4 ms | 5 | 5.2 | 0.15 | 136.3 |
| nodress_formaProps (`__NODRESS` mirror proven) | 116.6 / 200.0 / 200.1 / 216.7 | 100–183:14, 183–200:29, 200–217:114 | 4.0 / 70.1 ms | 2.6 / 4.2 ms | 5 | 5.2 | 0.15 | 133.8 |
| minimal_quarter (`?tier=minimal&scale=0.2`, frozen) | 16.6 / **116.7** / 183.4 / 216.7 | 10–16.7:1, 60–100:10, 100–183:74, 183–200:49, 200–217:7 | 4.0 / 5.3 ms | 2.6 / 3.3 ms | n/a (locked) | 7.0 | 0.04 | 135.3 |

Read together: (a) says 200 ms while (b)+(c) say ~7 ms — but that is NOT the supply-eating-the-frame
signature, because the control proves the supply is 16.7 ms and **the game page itself reaches
16.6 ms once its pixel cost drops** (minimal_quarter min). The missing ~190 ms is SwiftShader
rasterizing and presenting the game's own canvas OFF-callback (GPU-service thread, after
`renderer.render` returns); the rAF delta is the true present cadence and it tracks the game's
pixel cost: **−83.3 ms for 0.15→0.037 Mpix at unchanged geometry (135.3k tris) ⇒ ≈737 ms/Mpix
marginal, ≈90 ms fixed floor** — consistent with the locked 0.92-Mpx rows (~600 ms ≈ 90+0.92·~550).

## Verdict

**INSTRUMENT OK — the adaptive fps figure is the game's cost on this rig, not the frame supply.**

1. **The 54-row table stands.** No row is retracted or re-labelled UNMEASURABLE (rig). "0 of 16
   adaptive rows clear ≥10 fps" remains measured rig-truth: the game genuinely presents at ~5 fps
   on SwiftShader at minimal tier — an unrebutted bar-miss, still valid grounds for the renderer
   brief. Rows stay comparable as `qa-fleet/1`.
2. **Why the LOD ladder looked dead (and wasn't):** at the settled 0.15 Mpix the cost is fill+present
   bound; the measured sensitivity to pixels is ~737 ms/Mpix while 85k triangles of scene LOD
   difference buys single-digit ms at this tier, and every frame lands on the 16.7 ms BeginFrame
   quantization grid (183/200/217 are adjacent bins of a real ~150–215 ms spread — see histograms).
   §7's `ms ≈ 10.2 + 1.13·tris_k` is the wrong frame for adaptive rows: it is a tri-linear model fit
   where tris dominate; here pixels dominate. The flat 183-vs-200 across 2× triangle counts is
   physics, not a dead meter — proven responsive by the quarter arm.
3. **`?nodress=formaProps` is a null arm at this pose** (Δtris −2.5k, Δp50 0.0 ms, mirror proven):
   formaProps draws ~nothing at the Abbey plaza view, so it cannot falsify anything here; a future
   A/B must name the groups actually on screen (the quarter arm is the one that discriminated).
4. **Flags:** the unthrottle trio changes nothing on this host (control 16.7→17.4 ms) — do NOT
   adopt it as a fix; the qa-fleet/2 bump question is moot for this reason (Director's call stands
   regardless; my 3-flag arm is stamped `qa-fleet/1+args-3f5f1786`, hash reproduced independently).
5. **Cheapest changes to make the adaptive metric meaningful** (in order): (i) one line in
   `abbey_fps.cjs pacing()`: keep the delta array (or its histogram) in telemetry — percentiles-only
   is what hid the quantization and made the table unreadable; (ii) add two ~2-min in-band rig arms
   per wave: a 10 s empty-page control (detects a genuinely capped host, which this one is not) and
   one quarter-pixel sensitivity arm (proves the meter is alive on the night it ran — a wave where
   quarter does NOT beat default by >40 ms is the wave to distrust); (iii) NOT needed: a non-rAF
   clock — clock (b) IS the optimistic non-rAF view (4 ms/frame) and would actively lie about fps,
   and `EXT_disjoint_timer_query_webgl2` is available whenever GPU-side split of the ~90 ms floor vs
   raster is wanted later.
6. **Audit hygiene:** the fleet runner was SIGKILLed host-side mid-wave (3rd victim of the known
   host hazard); the detached-scenario architecture meant the measurement survived untouched — see
   `recovery.json`. Both sandboxes deleted by this worker, ledger closed.
