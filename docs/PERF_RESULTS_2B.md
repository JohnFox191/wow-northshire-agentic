# PERF_RESULTS_2B — Round 2b performance gate: measured, not guessed

**Perf lane (Round 2b). Anchored on `main` `5f7c049` (gate `a391123` is an ancestor).**
**Builds measured (every number below is labelled):**
- `f95b1d6` — `branch build (perf-render)`: `?scale` bench override, `?noforms` props seam, governor
  notice de-accumulation, and the four measurement scenarios. → the floor sweep, overdraw, props cost,
  sharpness pair, and pacing-BEFORE tables.
- `0ddea52` — `branch build (perf-render)`: `?nodress` dressing seam, governor **fast startup-probe
  (first cut, failed honestly in Daytona)**, SHA/clock labelling, `dressing_2b` ladder. → the dressing
  kill-or-cure tables.
- `621f61c` — `branch build (perf-render)`: B41 governor fix v2 (**harmonic** window fps + 8 s
  healthy-disarm gate).
- `0ed49b1` / `5f4f807` — landing-floor search (0.45 / **0.40**), each cloud-measured.
- `6843c32` (fleet label `263db29`, pre-amend tree-identical SHA) — B41v5 **low-boot policy**:
  the final pacing tables (fleet2f, 2/2 samples ≤5 %).

**Clock on every timing number:** wall-clock `requestAnimationFrame` timestamps, patched before any
page script, `fps = frames/Δt`, p50/p95/worst from raw consecutive timestamps (never Game.ts's
clamped `1/dt`, which floors at 10). **Basis: Daytona cloud SwiftShader (Subzero), warm snapshot,
CSS 1280×720 window fixed — `renderScale` shrinks the internal BUFFER, not the window.** Host fps
was never used (the host sat at load ~38–84).

*SHA lineage note:* the branch was rebased onto `main` twice during this round (cleanly, zero file
overlap), so SHAs cited from telemetry (`f95b1d6`, `0ddea52`, `621f61c`, `0ed49b1`, `5f4f807`,
`263db29`) are the **measured branch tips as they existed at measurement time**; their rebased
successors carry identical trees under new SHAs on the current branch head line. Each number is
bound to the SHA printed in its own `telemetry.json`, not to the current branch head.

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

**Two levers, decomposed — with the causal claim hedged to what the table supports:**
- **mine vs open-field: pixels are NOT the whole story.** The mine runs **4× fewer calls (56 vs 223)
  at HIGHER coverage (2.25 vs 1.47 layers/px) and higher fps.** So the interior's speed is not cheap
  pixels — something about per-call CPU throughput or frustum-culled objects (514 culled) helps. But
  the same table cuts against a pure call-count story: **4× the calls mine→open buys only a 1.12×
  fps drop, while 1.8× more calls into the abbey costs 1.5×** — non-monotone, consistent with calls
  mattering only above a threshold, or with calls proxying for screen-space fill.
- **abbey vs everything = high calls AND high coverage — the ladder (§6) adjudicates which.**

**Prediction (stated before measurement, build `0ddea52` extrapolation, pre-registered for perf-2c's
per-category decomposition at abbey / scale 0.45):** R5's +2.8 fps tracks **call count removed**, not
category identity — forma props (~26 calls) ≈ small; river + grass + dressing (few calls, many tris)
≈ medium; any `abbey_*` chunk removal ≈ large per-call but is **attribution only, never a lever** (it
deletes the hero).
**Falsifier:** if a low-call / high-tri category (terrain, abbey chunks) moves fps materially more
than its call count predicts, "calls are causal" gets the same public correction as
`fps ≈ 0.98/Mpx + 0.53` got — and the real cost is per-pixel fill, which means mesh-merge/atlasing
work is worth roughly nothing and only the resolution floor moves fps. Either way one consequence is
named: if calls ARE causal, the abbey's ~410 calls/frame (of which effects = 2, Forma props ≈ 26,
both measured) leave the abbey's own un-merged meshes as a real, un-pulled engineering lever.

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

## 5. Governor boot-policy fix (B41) + pacing AFTER — `621f61c` (v2) + `0ed49b1` (v3, fleet2d)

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
`minimal` reached at **~12 s vs 27.2 s**, reported fps honest (2–5) throughout. BEFORE numbers are the
§4 table (adaptive row: 36.9 %, {6/2/50}, settle 28.2 s).

**AFTER v2 — `621f61c`, fleet2c, same scenario/clock, 2 samples, adaptive = governor LIVE at abbey:**

| sample | p95 | worst (ms @ frame, class) | % >250ms | stalls BOOT/SETTLE/**STEADY** | settle |
|---|---|---|---|---|---|
| A | 283 | 2466 @ #2 BOOT | **6.8** | 4 / 2 / **8** | full@0 → low@6.8s → **minimal@8.7s** |
| B | 300 | 1833 @ #4 BOOT | **11.9** | 6 / 1 / **17** | full@0 → low@4.2s → **minimal@6.3s** |

The descent is fixed by design: **28.2 s → 6.3–8.7 s**, STEADY stalls 50 → 8/17, and the governor
lands where the sweep says the game should live within one startup probe. But ≤5 % is still missed,
and the residue is one named variable: the STEADY stalls are slow-but-not-tier-changing frames at the
abbey **with `minimal` landing at 0.55** — precisely where §1's sweep measured the p95 sitting ON the
250 ms boundary (0.55: max 5 % >250 ms; 0.45: 0 %, fps tied). So the tier's landing floor moved to the
sweep-proven sufficient floor.

**AFTER v3 — `0ed49b1` (minimal lands at 0.45), fleet2d, 2 samples:**

| sample | p95 | % >250ms | stalls BOOT/SETTLE/**STEADY** | steady-window %>250 | settle |
|---|---|---|---|---|---|
| A | 300 | **8.1** | 3 / 2 / **12** | 4.6 % | full@0 → low@6.2s → **minimal@8.2s** |
| B | 233 | **4.9** | 7 / 0 / **5** | 2.2 % | full@0 → low@3.5s → **minimal@5.5s** |

Better (STEADY 8/17 → 12/5, steady-window ≤5 % on both samples), but the FULL-window number still
missed on 1 of 2 — the abbey tail at 0.45 sits ~1 point under the wire, and the harness's own
locked-floor mode had measured **0.40 at 1.0/1.1 % with STEADY 0/0 four independent times**, at
*slightly better fps* than 0.45 (sweep abbey 6.5 vs 6.0). So the landing floor moved one last notch:

**AFTER v4 — `5f4f807` (minimal lands at 0.40), fleet2e, governor LIVE, 2 samples:**

| sample | p95 | % >250ms | stalls BOOT/SETTLE/**STEADY** | steady-window %>250 | settle |
|---|---|---|---|---|---|
| A | 283 | **6.9** | 3 / 2 / **11** | **1.9 %** | full@0 → low@6.6s → **minimal@8.7s** |
| B | 217 | **4.0 ✓** | 5 / 1 / **4** | **0.9 %** | full@0 → low@4.5s → **minimal@6.5s** |

Steady-state after settle is now decisively inside the gate on both samples (1.9 % / 0.9 %) and the
locked 0.40 floor measures 1.0–1.1 % — five independent runs. But the FULL 45 s window still failed
1 of 2 samples (6.9 %), and the two rows show exactly why: sample A's descent took 8.7 s because its
first probe window was poisoned by load stutter (the 8 s healthy-gate held, as designed) and all the
excess sits in BOOT + descent-window frames. The last variable with a name on it was the boot default
itself — so the policy stopped starting at a tier nobody chose:

**AFTER v5 — boot measured at `263db29` (tree = `6843c32`; label is the pre-message-amend SHA —
identical content, verified by `git diff`), fleet2f, 2 samples:**

| sample | p95 | % >250ms | stalls BOOT/SETTLE/**STEADY** | steady-window %>250 | settle |
|---|---|---|---|---|---|
| A | 200 | **2.6 ✓** | 3 / 1 / **2** | **0.9 %** | low@0 → **minimal@6.6s** |
| B | 200 | **1.6 ✓** | 3 / 1 / **0** | **0.0 %** | low@0 → **minimal@6.4s** |

**VERDICT: the pacing sub-gate (≤5 % frames >250 ms) is MET with the governor LIVE, at the hero
abbey pose, in the FULL 45 s window that starts at frame 0, 2/2 samples — worst 2.6 %.** The shipped
policy is the conjunction of all five steps: boot at `low` (never pay a `full` tier nobody chose),
harmonic startup-probe descent (one step, ~6.5 s), `full` earned only above 40 fps average, and the
0.40 landing floor. What remains above zero is exactly four BOOT-class frames — the ~2.4 s
first-render (shader compile + first texture upload), a fixed cost measured at every basis and every
floor, attributed but NOT fixed here; the candidate fix (`renderer.compile()` pre-warm during the
loading screen) is handed to the integration wave with its numbers in §4.

Full ladder, same scenario/pose/clock throughout, every row 2 samples, worst-of-2 quoted:

| build | policy change | worst %>250ms | STEADY stalls | settle to minimal |
|---|---|---|---|---|
| `f95b1d6` | baseline (start at full, 30-sample descent, lands 0.55) | **36.9** | 50 | **28.2 s** |
| `621f61c` | + harmonic startup-probe | 6.8–11.9 | 8–17 | 6.3–8.7 s |
| `0ed49b1` | + lands at 0.45 | 8.1 | 5–12 | 5.5–8.2 s |
| `5f4f807` | + lands at 0.40 | 6.9 | 4–11 | 6.5–8.7 s |
| `263db29` | + **boots at low** (full is earned) | **1.6–2.6 ✓ MET** | 0–2 | 6.4–6.6 s |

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
trees, river and village props (78 draws, ~42.5k tris co-vary) — gains +2.8 fps, and even that still
misses 10 at 0.45 and is a look regression, not a free lunch. **Resolution is the only pixel lever that
exists at the hero pose; B1's fps half ships documented NOT MET** unless the governor-policy win (§5)
alone clears the restated pacing bar. R5's co-variance of calls with triangles is exactly why the §2
prediction is routed to perf-2c's per-category decomposition before "calls vs fill" is concluded.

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
(§6) is preferred if it exists. **Note on the shipped minimal tier:** after B41v4 the governor's
`minimal` lands at renderScale **0.40** (512×288) — i.e. exactly the middle column of these montages.
The 0.40 characterization above is therefore not hypothetical worst-case; it is the shipped look of
the minimal tier on slow machines, chosen because the same column's pacing measurements (1.0–1.1 %,
STEADY 0) are the only floor that wins the pacing half of the gate. 0.33 remains reachable only by
explicit bench override.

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

## 9. Second cost of the boot policy — placement vs promotion (Director question, answered `8c928fd`)

The Director measured what boot-at-`low` silently does to the Abbey's dressing: FormaProps gates
placement on the boot tier, and the gate's premise ("the governor only steps down") had died with
B17's two-way hysteresis. On the shipped tree a session places **15 children / 80 meshes / 11,680
tris** (the locked-`low` row) instead of the old **19 / 98 / 13,498** — and a machine that later
earned `full` never created the 18 full-tier props at all. Both published costs of the pacing fix —
resolution and now this — were real; only the first had been written down.

**Design answer: neither "boot tier forever" nor "place everything at boot". Placement is gated on
the boot tier (boot cost = the measured pacing substrate, untouched) and lazily EXTENDED — each row
placed exactly once — at the moment a tier upgrade unlocks it.** A machine that earns `full` pays
the 18 async loads seconds after proving it can afford them; a machine that never climbs pays
nothing it could not spend. Nothing is ever un-placed; demotion hides, as before.

Verified ladder (local headless census, same metric as the Director's table):

| session | boot | after earning `full` | after re-demoting (visible) |
|---|---|---|---|
| default (boots low) | 15 / 80 / 11,680 | **19 / 98 / 13,498** | **53 / 6,804** |
| `?tier=minimal` → promoted | 8 / 53 / 6,804 | **19 / 98 / 13,498** | — |
| `?tier=full` (explicit) | 19 / 98 / 13,498 | — | — |
| `?noforms=1` → promoted | 0 | 0 (seam holds) | — |

Cloud insurance on the new tree (adaptive, same 45 s window/clock, 2 samples, `BUILD_SHA=8c928fd`):
**2.0 % / 0.8 %** > 250 ms — both inside the gate, STEADY-class stalls 1 / 0, steady-window 0.4 % /
0 %, settle `low@0 → minimal@4.8 s / 3.3 s`, zero page errors. The MET verdict not only holds on
this tree, both samples beat the fleet2f pair it was certified on.

## 10. Ship statement


**Pacing sub-gate (≤5 % frames >250 ms): MET by policy, governor LIVE, 2/2 cloud samples.** The
shipped boot policy (`621f61c`+`5f4f807`+`6843c32`, §5) — boot at `low`, harmonic startup-probe
descent, `full` only earned above 40 fps, 0.40 landing floor — measures **1.6 % / 2.6 %** over the
full 45 s window at the hero abbey, settling in **6.4–6.6 s** instead of 28.2 s, steady-window
0–0.9 %. Before the policy: 36.9 % / 28.2 s / 50 STEADY stalls. The only residue is the ~2.4 s
first-render BOOT frame (shader compile + first upload), a fixed cost present at every basis,
attributed in §4 and handed forward with a candidate fix.

**fps sub-gate (≥10 fps at CSS 1280×720): NOT MET at the hero abbey pose, with no cost-free fix
available.** The floor sweep reaches 10.7/10.2 fps at 0.33 in ordinary terrain but plateaus at 6.7 at
the abbey — monotone across the whole sweep — and the dressing ladder proves why: with the sky dome,
river, ALL ground dressing and every Forma prop deleted (a look regression, −78 draws, −4.6 layers/px)
the abbey still only reaches 7.0 @0.55 / 9.2 @0.45. The remaining cost is the hero building's own
chunks and terrain fill; the only further lever is deleting the hero. The shipped 0.40 landing floor
measures 6.3–6.5 fps at the abbey / 9.5–9.7 open-field — chosen for the pacing win it buys, not
pretended to be an fps fix; 10+ exists only at 0.33 in ordinary terrain, and the abbey never clears
10 at any floor. Native `renderScale=1.0` (3.0–3.1 fps abbey / 4.6–5.0 open) stays published
unsoftened in §1. **The bar is not moved: B1 ships documented NOT MET on the fps half, MET by design
on the pacing half.**

Two honest footnotes: the working model `fps ≈ 0.98/Mpx + 0.53` is retracted (§1); and B42's
"13.71 layers/px, occlusion cannot rescue them" framing was a false lead built on a true metric —
the removal ladder (§6) shows the abbey's cost is NOT removable overdraw — whether the residue is
per-call throughput or per-pixel fill is being adjudicated by perf-2c's per-category decomposition (§2).

**UNMEASURED / not attempted (stated, not hidden):**
- Entity/avatar/VFX draw merges (230 SOLID_LAM draws) — **off-limits** (B10/entities); patch request
  stands. Would help the *structural* count. Whether that is a real fps lever is exactly the
  calls-vs-fill question §2 pre-registers for perf-2c to settle: if calls are causal, entity
  culling/merge is the biggest *legitimate* untried lever (and it is not this lane's to land); if fill
  is causal, a merge tool is worth roughly nothing and this bullet is the warning label.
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
