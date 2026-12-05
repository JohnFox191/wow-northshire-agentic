# QA Smoke Wave — frozen `df5088e` (Daytona cloud fleet)

Lane `qa-fleet-interim`. Branch `qa-fleet-interim`, **never merged**, `src/**` untouched (verified:
`git diff --name-only origin/main...HEAD` contains no `src/` path). Ordered by the Director's
SMOKE WAVE GO message: *"integration-verified SHA is `df5088e` … do not treat earlier `main`
movement as the trigger"* — so this wave is **one labelled commit**, and `main` having advanced
past it (`81d41e6`, which adds `__PERF_CENSUS__`) is recorded here rather than chased mid-wave.

| | run 1 (smoke) | run 2 (gap-fill) |
|---|---|---|
| Game commit | `df5088e` (W1c flat pass, B13 save chain, B20 `setTimeOfDay`) | same |
| Warm snapshot | `wow-pt-warm-08007833a9` | same |
| Scenarios | 8 | 4 |
| Game verdicts | 6 | 4 |
| Fleet/harness failures | **2 — both mine, see §6** | 0 |
| Boot rule | `?nosave=1` on the real command line (verified in the launch log) | same |
| Peak concurrent | 6 of 8 | 4 of 8 |
| Teardown | `TEARDOWN VERIFIED: 0 of our sandboxes alive (org total alive: 0)` | same |

Every timing below is **`wall`** unless labelled otherwise. Pixel statistics, draw counts and
event presence are clock-independent and are called out as such.

---

## 1. Scenario results

### 1.1 run 1 — 8 scenarios at `df5088e`

| Scenario | Verdict | install `wall` | total `wall` | `save_isolation` | `sentinels` |
|---|---|---|---|---|---|
| `boot` | PASS | 3.4 s | 24.6 s | not-recorded¹ | not-harvested¹ |
| `mine_interior` | PASS | 2.4 s | 43.0 s | — | — |
| `kobold_candle_flee` | PASS | 2.4 s | 35.4 s | not-recorded¹ | not-harvested¹ |
| `defias_vineyard` | PASS | 2.4 s | 40.5 s | not-recorded¹ | not-harvested¹ |
| `lighting_daynight` | PASS | 2.4 s | 53.6 s | **enforced** | harvested: all seams handled |
| `perf_locked` | PASS | 3.4 s | 111.6 s | **enforced** | not-harvested¹ |
| `abbey_plaza` | **FAIL — harness-reason (my bug)** | 3.4 s | 45.2 s | — | — |
| `bridge_shot` | **FAIL — harness-reason (my bug)** | 3.6 s | 40.2 s | — | — |

Both failures are `ReferenceError: Cannot access '__sent' before initialization`: my own
sentinel-drain patch was committed calling a function that was never defined in those two files,
declared below its own use. **No game code was implicated** — both scenarios had already reached
`phase: play`, WebGL2, their camera poses and their screenshots before the throw. §6 has the fix,
the local validation, and the re-run.

### 1.2 run 2 — gap-fill, fresh sandbox names, same SHA

| Scenario | Verdict | install `wall` | total `wall` | `save_isolation` | `sentinels` |
|---|---|---|---|---|---|
| `abbey_plaza` (`qa-day-v-abbey2`) | **PASS** | 2.5 s | 42.3 s | **enforced** | present-and-empty |
| `bridge_shot` (`qa-day-v-bridge2`) | **PASS** | 2.7 s | 38.8 s | **enforced** | present-and-empty |
| `perf_locked` (`qa-day-v-perf2`) | **PASS** | 2.4 s | 108.5 s | **enforced** | present-and-empty |
| `boot` (`qa-day-v-boot2`) | PASS | 2.5 s | 21.7 s | not-recorded¹ | not-harvested¹ |

¹ Field force-presented by `fleet.py` as an explicit "not-recorded / not-harvested" string because
those scenarios (authored by other lanes) do not call `assertFreshBoot` / `drainSentinels`. Silence
is never rolled up as a pass; it is also not a defect — it means that measurement was absent.

**Net: all 8 scenarios hold a passing run at `df5088e`.** `present-and-empty` is a real state: the
ring exists at this SHA and those scenarios simply never call a gm seam.

---

## 2. The question you asked: did W1c's −168 draws become fps, or just a smaller census?

### 2.1 Locked-tier fps — two independent samples, with the noise band stated

Same scenario (`perf_locked`), same warm snapshot, `?tier=` lock, **Mpx held identical**
(0.92 / 0.67 / 0.28 from the canvas backing store, not the CSS viewport), all tiers verified
lock-held (`tier_stayed_locked: true`, `tier_leaked_through_lock: false`), build `0.1.0-ci1`.
Idle fps is `wall`-counted rAF frames.

| Tier (locked) | Mpx | `ffd78fc` idle | `df5088e` run 1 | `df5088e` run 2 | my run-to-run noise |
|---|---|---|---|---|---|
| `full` | 0.92 | 1.6 | 1.6 | **1.6** | ±0.0 |
| `low` | 0.67 | 2.4 | 2.1 | **2.4** | ±0.3 |
| `minimal` | 0.28 | 4.0 | 3.7 | **4.1** | ±0.4 |

**Plainly: nothing converted.** The two `df5088e` samples bracket the `ffd78fc` numbers, so the
correct claim is *flat within ±0.4 fps*, and I am explicitly **withdrawing the "slightly worse"
reading I formed off run 1 alone** — run 2 showed low at 2.4 and minimal at 4.1, i.e. at or above
baseline. A single sample of this metric cannot resolve a 6 % draw change; that is the more useful
finding for how Round 2 should score perf.

The ≥10 fps gate stays **measured-below-threshold in every tier** (best 4.1 at 0.28 Mpx), and per
your `a26a2ca` gate policy the native `renderScale = 1.0` row is kept published unsoftened.

### 2.2 The census half, measured independently at identical camera poses

`__PERF_CENSUS__` does not exist at `df5088e` (it lands at `81d41e6`), so `tools/qa/draw_census.cjs`
reads three.js's own `renderer.info` immediately after a **forced** `renderer.render()` — available
at every SHA. Draw counts and triangles are clock-independent, so this half is legally measured
**on the host** (only rates are inadmissible at load ~100). Each SHA was rebuilt, served on its own
port, and the served bundle hash compared to its own `dist/` before measuring (FLEET-6, §6).

| Pose | `ffd78fc` calls | `df5088e` calls | Δ | Δ % | triangles (`ffd78fc` → `df5088e`) |
|---|---|---|---|---|---|
| spawn vista | 391 | 374 | **−17** | −4.3 % | 147 286 → 147 444 (+158) |
| abbey plaza (B2 hero framing) | 382 | 363 | **−19** | −5.0 % | 146 466 → 146 284 (−182) |
| mine road viewpoint | 146 | 142 | −4 | −2.7 % | 112 158 → 112 160 (+2) |
| mine cart yard | 120 | 111 | −9 | −7.5 % | 110 160 → 110 152 (−8) |
| **mine chamber (inside)** | 75 | 76 | **+1** | +1.3 % | 97 890 → 98 476 (+586) |

Readings, with the noise floor stated properly. **Within a run the census is exactly
reproducible**: every repeat at every pose returned an identical count (`min == max` in all ten
pose×SHA cells — a forced render after N counted frames is deterministic). The noise is
**cross-run**: the three mine poses drifted by 5–7 calls between my two independent host runs of
the *same* SHA, while spawn and abbey reproduced exactly. So −17 and −19 are claimed; **−4, −9 and
+1 at the mine sit inside my own cross-run drift and I do not claim them** — plausibly because the
mine's visible set depends on simulated state (moving NPCs, torch LOD) at the instant of the forced
render, which the static-dominated hero framings do not. Camera `y` is recorded per pose (chamber
`y = −0.9`, genuinely below the surface), so "inside" is verified rather than assumed.
Triangles move by at most 586 out of ~147 k (≤0.6 %, in both directions) — **triangle load is
unchanged**, matching your own note.

**The finding.** W1c collapsed **168 world scene objects** into the flat bucket (2734 → 2566, your
measurement). At the two hero framings the **rendered frame** lost 17–19 draw calls, about **4–5 %**,
and inside the mine chamber it lost none. Triangles are unchanged, as you recorded. Combined with
§2.1: a 4–5 % cut in rendered draw calls produces **no measurable frame-rate change at all** on
SwiftShader here, which supports your reclassification of structural draws as headroom rather than a
gate lever — the cost is per-pixel/artwork shading at 0.92 Mpx, not the draw list.

---

## 3. NEW MERGE REGRESSION at `df5088e` — `gm.setTimeOfDay` forwards HOURS into a `t01` parameter

**Severity P1, attribution game (`ui-vfx` `Runtime.ts` wrapper vs `World.setTimeOfDay`).**
This one only exists *because* B20 merged, and it is exactly the kind of thing Round 2 should not
inherit.

`World.setTimeOfDay(t01)` takes `t01 ∈ [0,1]` and clamps. `__WOW_DEBUG__.gm.setTimeOfDay(h)`
documents `h` as **hour ∈ [0,24]** and forwards it unchanged:

```ts
const h = clamp(Number.isFinite(hourRaw) ? hourRaw : 12, 0, 24);   // hour, 0–24
if (g && typeof g.setTimeOfDay === 'function') { g.setTimeOfDay(h); seam = 'game.setTimeOfDay'; }
…
if (veil && seam) veil.style.opacity = '0';   // veil steps aside because "the engine handled it"
```

`World` then does `Math.min(1, u)`, so **any GM hour ≥ 2 poses MIDNIGHT**. Measured in a Daytona
sandbox (`lighting_daynight/telemetry.json → unit_test`), by exact value equality on all eight
day/night light fields:

| `gm.setTimeOfDay(12)` returned | scene equals noon keyframe? | scene equals night keyframe? | UI veil opacity |
|---|---|---|---|
| `12` | **no** (all 8 fields differ) | **yes** (`night_diffs: []`) | `0` |

The captured frames make it unmistakable without reading a number:
`playtests/round1_smoke_df5088e/lighting_daynight/lighting_gm_hours12.jpg` (what the API calls "12")
is pixel-for-pixel a night pose — near-black field, candle glow — and sits next to
`lighting_noon.jpg` (the canonical `world.setTimeOfDay(0.5)` result, full daylight) on
`contact_sheet.jpg`. Same command, opposite intent.

The sentinel ring independently records `{seam: "game.setTimeOfDay", ok: true, reason: "handled"}`,
so the wrapper took the seam and suppressed its own veil — a playtest asking for noon is left sitting
in a genuine midnight pose while the API reports `12`. Before B20 merged this command had no seam and
fell back to the unit-correct UI veil, so **the merge made this command worse, not better**.

Blast radius: anything driving the clock through `__WOW_DEBUG__.gm` — the only day/night surface
advertised in `Runtime.ts`'s own type — including perf/day-night proofs that ask for noon. The
canonical `World/Game.setTimeOfDay(t01)` path is unaffected and correct (§4).

Second, smaller finding (**P3**): `docs/PERF_DAYNIGHT.md` says *"World.setTimeOfDay(t01) /
Game.setTimeOfDay(t01) … Both RETURN the DayState they applied"*, but `Game.ts` declares
`setTimeOfDay(t01: number): void` and the built bundle returns `undefined` (`game_lever_surface.type
= "undefined"`). World does return it. Same class of gap as B27 — read DayState off World, and fix
the doc or the signature.

**Why my own earlier scenario would have hidden this.** The pre-`df5088e` version of
`lighting_daynight.cjs` tried candidate names with **hours** as the argument. Had I run it unchanged,
its "night" and "day" frames would both have been posed at `t01 = 1`, it would have measured
"day looks identical to night", and I would have filed a **false B20 regression**. The units
detection is the whole rewrite; it is documented at the top of the file so the next reader does not
re-introduce it.

---

## 4. B20 `setTimeOfDay` — verified working on the canonical lever (all strict gates green)

| Gate | Result |
|---|---|
| lever callable (`world.setTimeOfDay`) | ✅ |
| required screenshots (default, golden re-apply, noon, night, golden return, restored) | ✅ 6/6 |
| poses visibly differ | ✅ noon sky **0.451** vs night **0.145**, delta **+0.306**, ratio **3.11×** |
| golden re-apply is an exact no-op | ✅ 0 differing fields vs the boot read |
| determinism `0.22 → 0.5 → 0.22` | ✅ 0 differing fields, on light **values** |
| measured DayState vs the published keyframe table | ✅ golden / noon / night all match |
| `sunDir` at golden | ✅ `[−0.684, 0.420, −0.596]`, max deviation **0.000** |
| no page errors before QA injection | ✅ 0 |
| `save_isolation` | ✅ **enforced** |

Two deliberate method choices, because both were traps:
- **Identity is asserted on values, not JPEG bytes.** `PERF_DAYNIGHT.md` itself excludes torch
  `PointLight`s (per-frame flicker) and `Sky.drift()` (stateful cloud rotation). A whole-frame
  byte comparison would have called a healthy build non-deterministic — 3 point lights are present
  and were read separately.
- **Rule 1 (drive a frame, do not hope for one).** Every shot is taken after ≥4 genuinely new rAF
  frames counted in `addInitScript`, never after a blind sleep; headless here runs ~4 fps, and the
  scenario reports any shot that had to time out waiting for frames (`stale_frame_risk`, empty here).

---

## 5. Baseline defects re-measured at `df5088e`

| ID | Measured at `df5088e` | Status after this wave |
|---|---|---|
| **B1** | best tier 4.1 fps at 0.28 Mpx; full fidelity 1.6 fps at 0.92 Mpx | open, unchanged |
| **B2** | my flatness oracle again emitted `LIKELY_FIXED` (std 0.169). **I am not issuing a B2 verdict from it** — and this wave I can name the mechanism, see §5.1 | reopened (Director's own false pass), not adjudicated here |
| **B8** | bridge water-side bands `b−g` = **−0.150 / −0.121 / −0.114** (top/middle/bottom) vs `ffd78fc` −0.151 / −0.123 / −0.119 | **still OPEN**, unchanged to 3 s.f. |
| **B27** | `__WOW_DEBUG__.state().quality` now returns `contract_tier: "full"`, `contract_fps: 60` alongside `grass`/`lowFx` | **FIXED** — measured, was ABSENT at `ffd78fc` |
| **B13** | `save_isolation = enforced` with `peek().reads = 0`, `writes = 0`, `northshire.save.v1` **absent** from storage, no `#save-prompt` node — first wave where this is enforceable | holding across 4 scenarios |
| **B17 / B24** | locked tiers: zero tier changes, no lock leak, both runs | lock side holds; live-governor stepping is the other lanes' evidence |
| **B33** | see §5.2 | **not reproduced by my oracle** — reported as a gap, not a refutation |

### 5.1 Why my B2 oracle false-passes — this wave I have the frame that proves it

`playtests/round1_smoke_df5088e/abbey_plaza/abbey_plaza_shipped.jpg` is the scenario's own
"shipped" framing. Reading it: the **`NORTHSHIRE` sign plane fills the lower half of the frame**,
so close that its lettering is smeared by the depth/fog blur and only `RTHSHIR` fits on screen.

That single frame explains the entire false pass. My oracle measures detail (std and high-frequency
energy) in the **lower two-thirds** of the frame and calls the region "not a flat near-camera plane"
if the detail exceeds a threshold — and the thing occupying that region is a **large sign with
text on it**. Lettering is about the highest-detail content a frame can contain, so the oracle
passes on an image where the sign plane may be *exactly the flat near-camera plane B2 is about*.
`LIKELY_FIXED` here is measuring typography.

This is why I will not issue a B2 verdict from that oracle at any SHA, and it is a stronger version
of the lesson in `QA_DEFECTS_INTERIM.md`: the oracle is not merely noisy, it is **looking at the wrong
subject**. A real B2 test has to exclude authored signage and HUD, or sample terrain specifically —
which is what `tools/qa/ground_probe.cjs` (canvas-only, camera pitched at bare ground, §5.2) is built
to do. Consequence worth flagging for Round 2: **the abbey "shipped" pose itself is a bad B2 test
site** regardless of the oracle, because the sign dominates it.



### 5.2 B33 — I built an oracle for it and it did not fire, so here is the honest boundary

`tools/qa/dot_pattern.py` measures lattice periodicity (2-D FFT, per-axis pixel scaling) and ships
a **self-test**: it plants three known stripe lattices and refuses to interpret real images unless
it recovers them. It now recovers 24/40/68 px as 23.9/41.0/66.2 px. (The first two versions failed
their own self-test — one passed `s=(512,512)` to `rfft2`, which zero-pads rows but truncates
columns, and mis-read every period by 1.68×. The self-test is what caught it.)

`tools/qa/ground_probe.cjs` then captures **canvas-only** ground frames (HUD/chat/boot card are DOM
and cannot enter them) with the camera pitched down at three poses, run at both SHAs through
`served_run.py` so each is proven against its own `dist/`.

- Phase-randomised surrogates (same power spectrum, no phase coherence) give ground/surrogate ratios
  of **1.0–1.4** across abbey courtyard, abbey courtyard (far), mine yard and spawn road, at both
  SHAs. A true lattice needs strong phase coherence, so **no periodic dot lattice is present in
  these crops** — before or after.
- The one band that did exceed my threshold was the **bottom strip of the Abbey hero shot** (ground/sky
  2.3). I refused to report it: that strip contains the reopened B2 sign plane and HUD lettering, and
  lettering is precisely what already fooled a std-based oracle once this round. Reading it as B33
  would have been the same mistake twice.
- Strongest single structure found: abbey near-ground, wavelength **50.0 px**, identical at both SHAs
  with phase-coherence 1.27 — a dominant texture *scale*, not a grid, and not a regression.

**So: B33 stands as your visual finding; my static-frame oracle cannot see it and cannot clear it.**
I then tested the other hypothesis rather than stopping at a negative. `ground_probe.cjs` gained a
temporal mode (`GROUND_REPEAT=6`, six canvas captures at one pose separated by **counted** frames;
24 frames, provenance-verified build) and the per-pixel temporal-variance map was run through the
same self-tested detector:

| Pose | mean per-pixel temporal std (/255) | pixels changing >1 level between frames | temporal phase-coherence (ground/surrogate) |
|---|---|---|---|
| abbey courtyard | **23.7** | 100 % | 1.00 – 1.27 |
| abbey courtyard (far) | 13.5 | 88.8 % | 1.20 – 1.38 |
| mine cart yard | 13.4 | 96.1 % | 1.00 |
| spawn road | 20.9 | 99.8 % | 1.00 |

The frame **is** temporally unstable — nearly all of the ground changes between frames at these frame
rates — but that instability carries **no periodic structure** either. If B33 reads as shimmer, the
shimmer at these poses is broadband, not a lattice. Two concrete asks to close it properly: (a) tell
me the region you are looking at, because mine are abbey courtyard, abbey courtyard 4 m back, mine
cart yard and spawn road at pitch −0.62 / −0.34; (b) if the dots have a recognisable on-screen size,
give me the spacing and I will narrow the 6–70 px search band to it — that window and my ground crop
are currently **my** guesses, not your observation.

Two extra data points from the wave's own shots (`analysis/`), because they narrow the search:
- **Nothing at dot scale anywhere.** Across abbey, mine, spawn, defias and kobold framings at both
  SHAs, no crop reached phase-coherence at wavelengths of 6–20 px — the band a screen-space dot
  lattice would occupy.
- **The strongest real structure found is 65 px, and it is scenery.** `kobold_camp` mid-ground gives
  coherence **1.40** at 65.0 px — identically at `ffd78fc` and `df5088e` — which is the farm's
  vine-row / fence-post spacing. A genuine layout feature, unchanged by the merge, not an artefact.

Which suggests the decisive test is **not pixel periodicity at all**: a stipple like this is normally
a texture-filtering property (a ground map sampled with `NearestFilter`, or without mipmaps, under
SwiftShader). One assert on the ground material's `magFilter`/`minFilter`/`generateMipmaps` —
readable through `__WOW_DEBUG__`, no frames involved — either finds it or clears the mechanism
outright. That is a 10-line scenario and I will write it on request.

---

## 6. Two harness bugs of my own, found and closed in this wave (`FLEET-*`)

| ID | Symptom | Root cause | Fix |
|---|---|---|---|
| **FLEET-5** | `abbey_plaza` + `bridge_shot` both FAIL with `Cannot access '__sent' before initialization`; `perf_locked` silently degraded to `sentinels: harvest-failed` | my sentinel patch added the **use** of `drainSentinels` in three files without adding the **function**, and declared it *below* the object literal that read it. Wave-2 ran the pre-patch files, so this only surfaced at `df5088e` | canonical function inlined into all three scenarios (fleet ships one `.cjs` per sandbox), call hoisted above the summary. **Validated locally against a provenance-checked `df5088e` build before any sandbox was spent** — both pass, `save_isolation=enforced`, ring `present-and-empty` |
| **FLEET-6** | a "before" ground capture was actually the *other* SHA's bundle; and 7 of my preview servers were found alive after I had "stopped" them | `nohup npx vite preview &` records the **wrapper** pid — killing it orphans the `node` grandchild that still holds the port, and a later run on a reused port then measured the stale build. My three hand-written served-vs-dist checks also compared `assets/index-x.js` against `index-x.js`, so they printed a meaningless `match=NO` | `tools/qa/served_run.py`: owns the real child pid, waits for a real 200, compares **basenames**, **refuses to run** unless the served bundle is that tree's own `dist/`, and terminates the child it started (verified: "terminated (no orphan)"). All 7 of my orphans were killed by exact pid after checking each cmdline runs from `/tmp/opencode/qa-fleet-interim`; **no other lane's server was touched** |

FLEET-6 also produced a self-correction worth keeping: my first `INSTALL_DEADLINE_S` work and this
sweep both found that "I recorded a pid" is not the same as "I can stop this process".

Fleet-side hardening landed this wave: `INSTALL_DEADLINE_S` (default 420 s) now fails a poisoned
npm replica **early** instead of grinding 790 s of retries, and the comment claiming the npm crash
was "partly contention-driven" — which my own control run refuted — is replaced with the refutation.
The other named follow-up, *cold-boot the scenario instead of retrying a poisoned replica*, is still
**unimplemented**.

---

## 7. Not covered here

1. **`?nosave=1` behaviour for other lanes' scenarios** — `boot`, `kobold`, `defias`, `mine` still
   don't call `assertFreshBoot`, so their rows say `not-recorded`, not `enforced`.
2. **Quest-chain completion end-to-end** — still the P0 the phase timeouts point at; needs a
   dedicated Round-2 chain scenario.
3. **`__PERF_CENSUS__` at 81d41e6** — my census reads `renderer.info`; once the wave SHA includes
   the object, the byTopLevel split should replace my per-pose numbers.
4. **B33 targeted test** — see §5.2.
5. **B5 (ground material/lighting) and B7 (abbey proportions)** — still no oracle, still reported as
   gaps rather than passes.
