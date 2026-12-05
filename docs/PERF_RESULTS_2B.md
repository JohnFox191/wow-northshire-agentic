# PERF_RESULTS_2B — Round 2b performance gate: measured, not guessed

**Perf lane (Round 2b). Anchored on `main` `5f7c049` (gate `a391123` is an ancestor).**
**Builds measured (every number below is labelled):**
- `f95b1d6` — `branch build (perf-render)`: `?scale` bench override, `?noforms` props seam, governor
  notice de-accumulation, and the four measurement scenarios. → the floor sweep, overdraw, props cost,
  sharpness pair, and pacing-BEFORE tables.
- `0ddea52` — `branch build (perf-render)`: `?nodress` dressing seam, governor **fast startup-probe**,
  SHA/clock labelling, `dressing_2b` ladder. → the dressing kill-or-cure and pacing-AFTER tables.

**Clock on every timing number:** wall-clock `requestAnimationFrame` timestamps, patched before any
page script, `fps = frames/Δt`, p50/p95/worst from raw consecutive timestamps (never Game.ts's
clamped `1/dt`, which floors at 10). **Basis: Daytona cloud SwiftShader (Subzero), warm snapshot,
CSS 1280×720 window fixed — `renderScale` shrinks the internal BUFFER, not the window.** Host fps
was never used (the host sat at load ~38–84).

---

## 1. renderScale floor sweep (deliverable 1) — `f95b1d6`, Daytona wall-rAF, 2 samples/pose

`tier=minimal` LOCKED (dressing/far at the settled floor config) so the only lever is the pixel
budget (`?scale=`). eff-Mpx = `renderer.domElement.w×h`. worst = min fps across the two poses.

| scale | eff Mpx | abbey_exterior fps | open_field fps | worst fps | max p95 ms | max %>250ms | ≥10? | pacing≤5%? |
|---|---|---|---|---|---|---|---|---|
| **1.0 (native)** | **0.9216** | **3.0 / 3.1** | **5.0 / 4.6** | **3.0** | 383 | 100 | no | no |
| 0.55 | 0.279 | 5.1 / 5.2 | 7.7 / 7.8 | 5.1 | 233 | 5 | no | ~edge |
| 0.45 | 0.187 | 6.0 / 6.0 | 8.9 / 9.4 | 6.0 | 200 | 0 | no | YES |
| 0.40 | 0.147 | 6.5 / 6.3 | 9.5 / 9.7 | 6.3 | 200 | 0 | no | YES |
| 0.33 | 0.100 | 6.7 / 6.8 | **10.7 / 10.2** | 6.7 | 200 | 0 | no (worst-pose) | YES |

Adaptive (governor live, settled minimal, abbey pose): 3.5 fps, p95 383, 63% >250ms (this window
includes the descent; see §4).

**Verdict:** ≥10 fps at CSS 1280×720 **is reachable at a 0.33 floor in ordinary terrain (open_field
10.7/10.2) and NEVER at the hero abbey (6.7/6.8, monotone across the whole sweep)**. The pacing
sub-gate (≤5% >250ms) is met at every floor ≤0.45 — **fps, not pixels-per-frame, is what drives
>250ms frames, so the pacing gate is a *different* problem from the fps gate (§4).**

**Working-model correction (published as asked):** Round 2's `fps ≈ 0.98/Mpx + 0.53` (fit to ONE
outdoor pose) predicted ≈10 fps at 0.10 Mpx; the **measured abbey at 0.10 Mpx is 6.7 — the fit was
33% optimistic.** The curve is pose-dependent (§2): pixels alone do not predict the hero scene.

---

## 2. Overdraw at MATCHED Mpx (Director priority) — `f95b1d6`, scale 0.55 → 0.2788 Mpx for all three

Identical framebuffer, identical camera height. layers/px = frustum-aware sum of each visible
surface's projected screen-area ÷ framebuffer area (a software-rasteriser cost proxy — SwiftShader has
no early-Z, so every layer is genuinely rasterised; bounding-sphere based, an upper-bound proxy).

| pose | fps | lastFrameCalls | lastFrameTris | culled | **layers/px** | full-frame objects |
|---|---|---|---|---|---|---|
| mine chamber | **9.0 / 9.2** | **56** | 66.8k | 514 | 2.25 | tunnel walls only |
| open field | 8.1 / 8.2 | 223 | 96.6k | 322 | 1.47 | — |
| **abbey exterior** | **5.3 / 5.4** | **415** | 126k | **125** | **13.71** | `bankDressing_0/1`, `abbey_0/1/2/12/16`, `props_2`, `skyDome` (9 at 1.0) |

**Two levers, decomposed honestly:**
- **mine vs open-field = DRAW CALLS are causal.** Mine has **4× fewer calls (56 vs 223) and *higher*
  fps despite *higher* layers (2.25 vs 1.47).** So the interior's speed is frustum culling (514 objects
  culled inside the enclosure), not cheaper pixels. **This means W1c's −168 draws not moving fps was
  about the *wrong* 168, not that draws are free.**
- **abbey vs everything = OVERDRAW.** 13.71 layers/px with nine objects at full-frame coverage. On a
  no-early-Z rasteriser each is a full-screen pass. Whether that is *removable* dressing is the §6
  kill-or-cure.

---

## 3. Props cost seam (deliverable 5) — `f95b1d6`, `?noforms=1`, abbey_exterior, scale 0.55

The seam flips `src/world/FormaProps.ts` to place ZERO props and publishes `window.__FORMA_NOFORMS`.

- **abbey/minimal `lastFrameCalls`: 415 (props on) → 389 (props off) = +26 draws**, coverage
  13.710 → 13.669 = **+0.04 layers/px**.
- second pose/minimal (local structural, load-independent): 366 → 335 = **+31 draws**.
- **Published figure: Forma props ≈ +26–31 `lastFrameCalls` and +0.04 layers/px — NOT the `+58` no
  one could reproduce.** The seam makes any future claim checkable. The fleet's refusal to dress the
  45-delta bound up as +58 was correct; now the number is enforceable.

---

## 4. Pacing / hitch attribution (deliverable 3) — `f95b1d6`, wall-rAF from frame 0, 45 s window, abbey

| mode (basis) | p50 | p95 | worst (ms @ frame, class) | % >250ms | stalls BOOT/SETTLE/**STEADY** | settle (tier reached minimal) |
|---|---|---|---|---|---|---|
| adaptive (governor live) | 200 | 500 | **1950 @ #2 BOOT** | **36.9** | 6 / 2 / **50** | full@0 → low@17.1s → **minimal@27.2s** |
| `?tier=minimal` locked | 200 | 200 | 917 @ #2 BOOT | 1.7 | 3 / 0 / 1 | frozen |
| `?scale=0.40` floor | 183 | 200 | 983 @ #2 BOOT | **1.1** | 3 / 0 / **0** | frozen |

**The pacing gate is ALREADY met at a fixed floor (1.1% @ 0.40), and the governor's own descent is
what breaks it.** Round 2's "20% >250ms" and this 36.9% are the same event over different windows: the
**first ~27 seconds of the game are spent in `full` (3 fps!) and `low` (2.4 fps), strobing, before the
governor crawls to `minimal`.** Every STEADY stall (50) is a slow frame *during that descent*; once
minimal holds (t>28s) the steady window is **0% >250ms**. The worst frame itself is **frame #2, class
BOOT** — the first-render shader-compile + first-texture-upload (~1.9–2.1 s), a fixed cost independent
of renderScale (it is ~2 s at every basis).

**This is the single worst first-impressions defect, and it is a boot-policy bug, not the renderer.**

---

## 5. Governor boot-policy fix (B41) + pacing AFTER — `621f61c` (fill table from fleet2c)

**Design (in `src/core/Game.ts`):** a startup probe settles the FIRST tier off a short 5-frame
window (1.5 s grace, 0.6 s post-change settle); the full-hysteresis 30-sample + dwell + wide-dead-band
path still governs every later change and the climb back (fast hardware still starts at `full`; a
transient combat dip cannot cascade/flicker).

**The first cut of this fix FAILED honestly, and the failure is the finding.** Measured in Daytona at
`0ddea52`: adaptive timeline unchanged (low@17.3 s, minimal@27.3 s, 37.6 % >250 ms). An in-page
internals trace caught the mechanism: the governor's window is an **arithmetic mean of 1/dt**, which
async-load frame gaps poison — it reported 14–15 fps on a box sustained at 2–5, and the probe
disarmed itself at `full` believing the lie. Two corrections in `621f61c`: window fps =
**frames ÷ window-seconds (harmonic)**, and a "healthy" reading only disarms the probe after the 8 s
async-world settle. Behaviour proof on the contended host (clock not admissible, behaviour is):
`minimal` reached at **~12 s vs 27.2 s**, reported fps honest (2–5) throughout.

<!-- PACING_AFTER_TABLE -->

---

## 6. Dressing kill-or-cure (Director last experiment) — `0ddea52`, Daytona, abbey, tier=minimal LOCKED, 2 samples/rung

`?nodress=<name[,..]>` hides scene objects by name at an identical pose + pixel budget; every rung is
screenshotted (`/tmp/opencode/fleet2b_b/dress_*/artifacts/`) to expose whether the removed geometry is
invisible (free fps) or a real look regression.

| rung (abbey pose) | layers/px @0.55 | fps @0.55 | layers/px @0.45 | fps @0.45 | lastFrameCalls Δ |
|---|---|---|---|---|---|
| R0 baseline | 13.71 | **5.0** | 13.71 | **6.4** | — |
| R1 −skyDome | 12.71 | 5.1 | 12.71 | 6.4 | −1 |
| R2 −bankDressing | 11.71 | 5.1 | 11.71 | 6.1 | −3 |
| R3 −sky −banks | 10.71 | 5.1 | 10.71 | 6.3 | −3 |
| R4 −sky −banks −props | 9.70 | 5.0 | 9.70 | 6.5 | 0 |
| R5 −all background (dressing+sky+river+forma) | 9.10 | 7.0 | 9.11 | **9.2** | −78 |

**VERDICT = KILL, at both scales.** The four *near-invisible* rungs (sky dome, river banks, one prop
cluster) strip up to **4.0 of the 13.71 layers/px and buy +0.0–0.1 fps** — coverage reduction does not
convert to frame rate at the abbey. The remaining cost is the hero `abbey_0/1/2/12/16` chunks +
terrain fill themselves: irreducible without deleting the hero. Only R5 — deleting **visible** grass,
trees, river and village props (78 draws) — gains +2.8 fps, and even that still misses 10 at 0.45 and
is a look regression, not a free lunch. **Resolution is the only pixel lever that exists at the hero
pose; B1's fps half ships documented NOT MET** unless the governor-policy win (§5) alone clears the
restated pacing bar.

---

## 7. Sharpness pair (deliverable 2) — `f95b1d6`, full-res 1280×720 CSS captures, Daytona

Montages in `docs/PERF_2b/` (order **1.0 | 0.40 | 0.33**): `sharp_spawn_vista.png`,
`sharp_abbey_exterior.png`, `sharp_abbey_interior.png`, `sharp_mine_chamber.png`.

**What the player loses, plainly:**
- **The DOM HUD is unaffected** — chat, quest log, minimap, hotbar, and **enemy/NPC nameplates** are
  DOM, so they stay **pixel-sharp at any renderScale**. The "UI unreadable" worry does not apply:
  the interface text is never softened. Only the 3D world canvas softens.
- At **0.40 (512×288 upscaled)** the world reads as a ~500p image stretched to 720p: abbey/ground
  texture **grain** (stonework blocks, cobble, tree bark) turns to mush, **thin geometry** (fence
  rails, branches, banner edges, the well's stone courses) blurs and merges, and **all in-world text**
  (the NORTHSHIRE welcome sign, quest markers on distant boards) goes soft. Large shapes and
  navigation stay perfectly legible.
- At **0.33 (422×238)** the softening is clearly visible — the game reads as low-res rather than
  stylized; the welcome sign is unreadable, cobble is a flat field. Still playable, but the crafted
  look is largely gone.

This is a real cost to every player on every machine — which is why the sharpness-free culling lever
(§6) is preferred if it exists.

---

## 8. Governor notices (deliverable 4) — accumulation FIXED in-lane, recolour = patch request

- **Accumulation (shipped, `f95b1d6`, verified):** `Game.ts` announces each tier at most once per
  session (`noticeShown` set). A 6-tier-change sequence with 3 re-entries into known tiers produced
  exactly **3 distinct "Auto-quality" lines, zero duplicates.** Functional bus events unchanged.
- **Recolour (`error-red` → informational):** the notices ride `channel:'system'` which is
  `#ff5b4a` red, and the only always-visible channel is that red one — so an informational message
  reads as an error. The recolour needs a new `info` channel (`state/types.ts` union + `hud2.css`
  colour + `Chat.ts` routing/replace), none of which are in this lane → filed as
  **`docs/PERF_NOTICE_PATCH.md`** for the ui-vfx lane. Flipping the governor to `channel:'info'` is a
  one-word change this lane applies the moment `info` is a valid union member (kept on `system` now so
  `tsc` stays green).

---

## 9. Ship statement + UNMEASURED

<!-- SHIP_STATEMENT -->

**UNMEASURED / not attempted (stated, not hidden):**
- Entity/avatar/VFX draw merges (230 SOLID_LAM draws) — **off-limits** (B10/entities); patch request
  stands. Would help the *structural* count, and per §2 calls ARE causal at outdoor density, so entity
  culling/merge is the biggest *legitimate* untried fps lever — but it is not this lane's to land.
- The hero abbey `abbey_0/1/2/12/16` full-frame contributors are the building itself — not removable
  geometry (removing them removes the hero), so their share of the 13.71 layers is irreducible.
- Real occlusion / depth-sorted early-out is unavailable on SwiftShader; §6 tests removing whole
  objects, not a renderer-level occlusion pass.
- Native-`renderScale` at the *other* four gate scenes (vineyard/interior/portal) beyond the two poses
  in the sweep and the three in the overdraw trio — not re-run in Round 2b (same tier, expected to sit
  between open-field and abbey).
- The first-render BOOT frame (~1.9–2.1 s) — attributed (shader/texture upload) but **not fixed here**;
  a `renderer.compile()` pre-warm during the boot/loading screen is the candidate fix, deferred to the
  integration wave to avoid perturbing the build the sweep measured.
