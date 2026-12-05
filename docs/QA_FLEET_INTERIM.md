# QA Fleet — Interim Round-1 Wave Report (Daytona cloud fleet)

Lane: `qa-fleet-interim` (Level-2 Daytona fleet operator). Branch `qa-fleet-interim`, **never merged**, `src/**` untouched.
Scope: prove the scenario matrix runs at scale on cloud sandboxes, and give hard before/after evidence
on the Director's baseline defects, against two frozen commits.

| | Wave 1 (BEFORE) | Wave 2+3 (AFTER) |
|---|---|---|
| Frozen game commit | `e1d91d2` | `ffd78fc` (Director's final Round-1 freeze) |
| Warm snapshot | `wow-pt-warm-08007833a9` | same |
| Scenarios attempted | 9 | 13 (wave-2: 9, wave-3 gap-fill: 4) |
| Reached a game verdict | 4 | **13** |
| Fleet-reason failures | 5 | 0 |
| Peak concurrent sandboxes | 8 | 8 (shared with settling wave-1 workers) |
| Teardown | verified in all `results.json` | `TEARDOWN VERIFIED: 0 of our sandboxes alive` (wave-2 and wave-3) |

Both waves are **one labelled commit each** — no run straddles two commits, so every row is joinable.

---

## 0. Reading conventions (Director's container-wide rules, applied)

**Clocks.** Every timing claim below names its clock:
- **`wall`** — real elapsed time (`performance.now()`, harness, sandbox install seconds).
- **`sim`** — `window.__game.time`, advanced by the dt-clamped loop (frame-rate independent).
- **`frames`** — counted rAF ticks.

**Attribution.** Every non-pass is tagged `game-reason`, `fleet-reason`, or `harness-reason`.
**Numbering.** `B<n>` is Director-assigned only (this doc cites `docs/BASELINE_DIRECTOR_CHECK.md` B1–B27).
Fleet bugs found by this lane use the lane prefix **`FLEET-1…4`**.

**FPS admissibility.** All fps numbers in this document come from **Daytona sandboxes** (4 vCPU, isolated).
The host at sample time was load average **69–84**, so no host-side rate is quoted anywhere here;
the host was used only for stills and pixel statistics, which are not CPU-contended.

---

## 1. Scenario results

### 1.1 AFTER — frozen `ffd78fc` (13 scenarios, 13 verdicts, 0 fleet failures)

| Scenario | Verdict | install `wall` | total `wall` | save_isolation | Evidence dir |
|---|---|---|---|---|---|
| `boot` | PASS | 2.3 s | 26.7 s | not-recorded¹ | `after_ffd78fc/boot/` |
| `abbey_plaza` | PASS | 2.6 s | 37.2 s | **NOT-ENFORCEABLE** | `after_ffd78fc/abbey_plaza/` |
| `bridge_shot` | PASS | 2.5 s | 34.6 s | **NOT-ENFORCEABLE** | `after_ffd78fc/bridge_shot/` |
| `mine_interior` | PASS | 2.4 s | 47.2 s | not-recorded¹ | `after_ffd78fc/mine_interior/` |
| `kobold_candle_flee` | PASS | 2.6 s | 34.5 s | not-recorded¹ | `after_ffd78fc/kobold/` |
| `defias_vineyard` | PASS | 2.6 s | 39.6 s | not-recorded¹ | `after_ffd78fc/defias_ffd78fc/` |
| `video_spawn_vista` | PASS | 2.4 s | 66.1 s | not-recorded¹ | `after_ffd78fc/video_spawn/` |
| `perf_tiers` | PASS | 2.6 s | 113.5 s | not-recorded¹ | `after_ffd78fc/perf_tiers/` |
| `perf_locked` | PASS | 2.6 s | 108.2 s | **NOT-ENFORCEABLE** | `after_ffd78fc/perf_locked/` |
| `lighting_daynight` | PASS | — | 36.4 s | — | `after_ffd78fc/lighting_daynight/` |
| `hud_suite` | PASS | — | 43.6 s | — | `after_ffd78fc/hud_suite/` |
| `defias_vineyard` (@`ffd78fc`) | PASS | — | 41.3 s | — | `after_ffd78fc/defias_ffd78fc/` |
| `defias_vineyard` (@`e1d91d2`) | PASS | — | 48.6 s | — | `after_ffd78fc/defias_e1d91d2/` |

¹ Field force-defaulted by `fleet.py` to `not-recorded (scenario did not call assertFreshBoot)`: the boot-isolation
change landed after that wave launched. The three scenarios this lane authors (`abbey_plaza`, `bridge_shot`,
`perf_locked`) all carry the real assertion. **Silence is never recorded as a pass.**

`sentinels` is likewise force-present; the ring does not exist at `ffd78fc` or on `origin/main`
(verified by `git grep`), so the correct value is *not-harvested / NOT-ENFORCEABLE*, not "seams verified".

### 1.2 BEFORE — frozen `e1d91d2` (9 scenarios, 4 verdicts, 5 fleet failures)

| Scenario | Verdict | Class | `wall` | Why it failed |
|---|---|---|---|---|
| `boot` | PASS | — | 26.3 s | — |
| `kobold_candle_flee` | PASS | — | 36.6 s | — |
| `interact_loot_corpse` | PASS | — | 93.9 s | — |
| `video_spawn_vista` | PASS | — | 72.2 s | — |
| `defias_vineyard` | FAIL | **fleet** | 0.3 s | `DaytonaConflictError: name qa-day-i-defias already exists` → **FLEET-3** |
| `mine_interior` | FAIL | **fleet** | 730.7 s | npm `Exit handler never called!` → **FLEET-2** |
| `perf_tiers` | FAIL | **fleet** | 795.9 s | npm → **FLEET-2** |
| `hud_suite` | FAIL | **fleet** | 757.0 s | npm → **FLEET-2** |
| `lighting_daynight` | FAIL | **fleet** | 728.8 s | npm → **FLEET-2** |

Plus `abbey_plaza` and `mine_interior_probe` at `e1d91d2` which completed in wave-1 run 1; their
`results.json` was later overwritten by a re-run, and the artifacts were recovered from the
group's run-1 backup into `before_e1d91d2/` — the before-pair is complete and correctly attributed.

**Wave-1 verdict: the matrix was NOT schedulable as one wave. All five failures are fleet-reason;
zero of them are a game defect, and none of those five scenarios ever rendered a frame.**

---

## 2. Defect verdict table — measurement vs fix status, kept separate

Round 1 is a measurement round. Each row states **what was observed at `ffd78fc`** separately from
**what the fix status is**, so a fix landing underneath the freeze cannot contaminate the number.

| ID | Area | Observed at `ffd78fc` (measured) | Fix status at `ffd78fc` | Evidence |
|---|---|---|---|---|
| **B2** | Abbey/sign hero shot | **My oracle is unreliable for this defect and I am not reporting a B2 verdict from it.** `abbey_plaza`'s `b2_adjudication` emitted `LIKELY_FIXED` (lower-⅔ std 0.159 vs flat threshold 0.075) on captures that Group B's visual review shows still contain **the giant opaque NORTHSHIRE logo plane filling the lower half of the shipped shot**. The heuristic only tests *flatness*, and heavy lettering drives std **up**, so a genuinely broken frame scores as "has detail" → a **false pass**, exactly the silence-read-as-success failure this round exists to catch. Whole-frame white fraction is also a weak discriminator here (baseline 8.3e-4 vs post-fix 1.1e-3, moving the wrong way). | **OPEN per Group B's visual review at `e1d91d2`**; Director closed the *material* at `ffd78fc` (`Mats.sign` warm-tan multiply) — the **plane's presence** is a separate geometry question my oracle cannot settle either way. | `before_e1d91d2/abbey_plaza/*.jpg`, `after_ffd78fc/abbey_plaza/*.jpg`, `telemetry.json` (`b2_adjudication` — treat as refuted) |
| **B3** | Dark mine interior | mean luminance **23.4 → 27.0 / 255** (e1d91d2 → ffd78fc, +15.7 %) but detail **std 23.3 → 19.0 (−18 %)**. Still ~11 % grey: the interior remains dark and lost local contrast. Group B's walk-in probe at `e1d91d2` (on foot, no debug teleport, `why_the_walk_failed: null`, 6 laborers inside) recorded std **0.0914** vs the 0.075 black baseline and spread 0.9986 — so the *pure-black* frame is gone, while the same review describes the chamber rendering as **a checkerboard of raw terrain tiles, a black void cube, and a stray floating quest marker** (`below_outdoor_surface: false`). | **Partially fixed**: blackness mitigated, texture correctness addressed by W1b; **luminance/contrast NOT fixed**, and the checkerboard + void-cube observations are unresolved visual defects. | `before_e1d91d2/mine_interior/*.jpg`, `after_ffd78fc/mine_interior/*.jpg`, `before_after.jpg` row 1 |
| **B4** | Atmosphere / day-night | Warm key present: **R−B = +0.056** at default and synthetic-day (mean 60.0/255, identical to 3 s.f.). Synthetic night drops to **18.7/255 (3.2× darker)**, R−B +0.006. Synthetic-day is **indistinguishable from default**. | B4 warmth **confirmed present**; **no day/night lever is testable here** — `Sky.setTimeOfDay` is still `fellBackTo: 'ui-veil'`. | `after_ffd78fc/lighting_daynight/lighting_{default,synthetic_day,synthetic_night}.jpg` |
| **B5** | Ground/terrain | **No dedicated measurement.** Ground is visible in every hero shot; this lane has no oracle that isolates it. Reported as a gap, not as a pass. | unknown — no evidence | (none) |
| **B7** | Abbey proportions | Hero framing is materially unchanged before→after (mean **63.1 → 61.9**, std 42.0 → 38.0). Proportion error is a *geometry* judgement my pixel oracle cannot make. | not adjudicable by this lane — needs visual review | `before_after.jpg` row 2 |
| **B8** | East bridge has no water | **PERSISTS.** Every sampled band is green-dominant: `b−g` = **−0.151 / −0.123 / −0.119** (top/middle/bottom), no blue water sheen. Independently corroborated: the same metric on the Director's own `director_baseline/04_east_bridge.jpg` gives −0.068…−0.109 and on `director_b2fix/04_east_bridge.jpg` −0.109…−0.138. Three independent captures agree. | **OPEN** (routed to the `River.ts` lane) | `after_ffd78fc/bridge_shot/bridge_water_side.jpg` |
| **B9/B16** | HUD / nameplates | `hud_suite` passes; minimap renders: **77 % opaque, 154 distinct colours, blank = false**, mean lum 0.458. | HUD surface present at this SHA | `after_ffd78fc/hud_suite/hud_spawn.jpg`, `hud_questlog.jpg` |
| **B19** | Negative `game.time` | **Symptom gone, root cause still observable:** `game.time` still reads **−0.4285 s** right after phase `play`, and the minimap took **4594 ms `wall`** to first paint after the boot card dismissed. The blank-disc symptom did not reproduce. | B19 not-reproducible-as-blank; the negative seed is still there | `after_ffd78fc/hud_suite/telemetry.json` (`notes`) |
| **B12** | Combat pacing | Kobold: swings and hits recorded, `combat_fps` **4.3**; Defias: `combat_fps` **2.9**. Clock used: **`wall`**. **B12 is CONFIRMED, not merely at risk:** Group B's kobold run recorded `kill_method` falling back to `debug gm.killAll` after **16 500 ms `wall`** in which the player landed only **4 swings at median 9.5 damage against a 65 HP kobold** — i.e. normal play cannot kill the first mob in a reasonable time and the harness had to cheat to finish the phase. Separately `Game.ts` clamps `dt` at 0.1 s, so wall-clock swing cadence and the 2.0 s in-game swing timer diverge ~2× on SwiftShader — a pacing verdict must name its clock or it compares two quantities. | **CONFIRMED (game)** | `after_ffd78fc/kobold/`, `after_ffd78fc/defias_ffd78fc/`, `report_interim_b.json` |
| **B18** | Vineyard camp pull | Defias run reaches `hostile_aggro_observed = true` with the camp engaged. | open | `after_ffd78fc/defias_ffd78fc/defias_vineyard_mid.jpg` |
| **B22** | `?quality=low` unwired | **FIXED (measured).** `?quality=low` now yields `tier_at_boot = low`, `render_scale = 0.85`, backing store 1088×612 — identical tier outcome to `?perf=1` (which additionally stacks World's 0.85 pixelRatio to 924×520). | **FIXED** | `after_ffd78fc/perf_tiers/telemetry.json` (`param_effects`) |
| **B17** | Governor cascade | Live run: governor still **stepped `low → minimal`** across the sample (one step per change, 5 s dwell) — hysteresis prevented a *cascade*, not the step, on a host that is genuinely below the drop threshold. Locked-tier runs show **0 changes and no lock leak**. | partially: no cascade; stepping still occurs under real load | `after_ffd78fc/perf_tiers/`, `after_ffd78fc/perf_locked/` |
| **B1** | FPS ≥ 10 gate | **Measured far below threshold** — see §3. Not softened: at 0.92 Mpx the hero scene renders **1.6 fps `wall`**. | open, zero headroom | §3 |
| **B25** | Lying `loot.acquired` | **Not reproduced in this direction.** At `e1d91d2` the corpse interaction produced **no `loot.acquired` event at all** (`loot_events: []`, `loot_event: false`) while `money_copper_increased: true` and `purse_matches_payload: true`, and `bag_before == bag_after == []`. So the bus did **not** over-claim; the discrepancy I measured is a *missing* loot event, and the gain arrived as money only. | my evidence contradicts an over-claim; supports a bus-coverage gap instead | `before_e1d91d2/loot/telemetry.json` (`checks`), `loot_window.jpg` |
| **B27** | Debug contract `quality.tier`/`fps` absent | **Confirmed at `ffd78fc` on the built bundle:** `__game.quality = {grass,fps:60,lowFx,tier}` but `__WOW_DEBUG__.state().quality = {grass,lowFx}` — `tier` and `fps` **ABSENT**. Emitted as `telemetry.contract_gap`. | open, routed to `ui-vfx-contract` (complete the snapshot, do not narrow the type) | `after_ffd78fc/perf_locked/telemetry.json` (`contract_gap`) |

---

## 3. Performance table — locked tiers, sandbox-measured

`perf_locked` pins one tier per page via `?tier=` (`Game.ts` sets the tier **and** `tierLock`, freezing the
governor), parks on the Abbey plaza hero scene, and counts rAF frames. The cost denominator is
**effective megapixels from the canvas backing store**, not the 1280×720 CSS viewport. All three tiers
**stayed locked for the whole sample** (`tier_stayed_locked: true`, `tier_leaked_through_lock: false`);
a tier that had moved would have been reported as a leak, not hidden. Build identity `0.1.0-ci1` recorded.

| Tier (locked) | render scale | backing store | **effective Mpx** | idle fps `wall` | **fps per Mpx** | walk fps `wall` |
|---|---|---|---|---|---|---|
| `full` | 1.00 | 1280×720 | **0.92** | **1.6** | 1.7 | 1.6 |
| `low` | 0.85 | 1088×612 | **0.67** | **2.4** | 3.6 | 2.5 |
| `minimal` | 0.55 | 704×396 | **0.28** | **4.0** | **14.3** | 4.1 |

Read as a cost curve: dropping 0.64 Mpx (69 % of the pixels) buys 2.5× the frame rate; the governor's
cheapest tier is **8.4× more efficient per megapixel** than full. `full`'s `fps/Mpx` (1.7) versus
`minimal`'s (14.3) says the art load, not just the fill rate, is what `full` is paying for.

Live auto-governor (`perf_tiers`, default column, for contrast): the game stepped itself down to
`minimal` (backing store 704×396) and measured idle **4.1 fps**, walk **5.3 fps** over 27.6 m of movement,
`frame_ms` p50 **200.1 ms** / p95 **350 ms** / worst **616.6 ms**. Gates: `tiers_completed 3/3`,
`all_samples_produce_frames true`, `no_page_errors true`.

**FPS ≥ 10 gate (B1): measured-below-threshold in every tier, including minimal.** That is the number,
stated rather than softened.

One scenario-side inaccuracy I will not pass off as a game fact: `perf_tiers` reports
`params_the_game_reads = [perf, aa, headless]`, but `?tier=` demonstrably works — `perf_locked` froze
all three tiers with `tier_lock_flag: true`. The enumeration is a gap in that scenario's probe, not a
missing game knob.

---

## 4. Fleet scaling, and a diagnosis I had to retract

**The honest sequence.** A single-sandbox canary booted warm in **21 s with 0 errors** and was initially
read as "8-wide schedulable". At the real 8-wide burst, **8 of 10 wave-1 scenarios died in `npm install`**
(`Exit handler never called!`). The canary was not a fleet result.

**The correction, which matters more than the fix.** I first told the Director the crash was "partly
contention-driven". Group A then ran a **`--parallel 1` control on the pre-fix tooling and it still
failed 4/4 at 380.6 s sequential**. The hypothesis was refuted by this lane's own control run: the crash
is a property of the warm snapshot's npm state, not of concurrency. Therefore:

- **the 8-wide run did not cause the npm failures, it exposed them**;
- the fix that actually worked was **gating on `node_modules/.bin/vite` instead of npm's exit code, plus
  `npm cache clean` between attempts** — the staggered retry sleep was treating the wrong variable and
  remains in the code as harmless dead weight.

After the fix, installs land at **attempt 1/4, exit 0, `vite=yes`, in 2.3–2.6 s `wall`**, and 13 of 13
wave-2/3 scenarios reached a game verdict.

**But the fix is partial and I will not round it up.** In the wave-1 re-runs two sandboxes
(`perf`, `mine`) logged **npm attempts 1/4 through 4/4 with `exit=1 vite=no`** and still died, burning
**791.0 s and 726.0 s `wall`** in install. Accept-on-vite therefore only rescues sandboxes whose warm
tree was already complete — it cannot synthesise a tree npm never wrote. **FLEET-2 remains partially open**
as a consequence, and two follow-ups are now obvious and unimplemented: cap *total* install wall time per
sandbox (4 × ~180 s of retry is worse than failing early and re-queuing), and treat 4 exhausted attempts as
a signal to cold-boot that scenario instead of retrying the same poisoned replica.

**Partial-failure accounting (not an aggregate pass rate):**
- Wave 1: 4 of 9 reached a game verdict; **5 died in install/recreate**, each with its attempt count recorded.
- `defias` at `e1d91d2` exhausted npm attempts 1–4 with `exit=1 vite=no`, **never rendered, therefore has
  no game verdict** — reported `FAIL / fleet-reason`, not dropped, with the consequence stated: **B12 got no
  Defias numbers from wave 1**. That hole was closed in wave 3 (`defias` PASS at both `e1d91d2` and `ffd78fc`).
- Group C independently found the failure is **per sandbox identity**: `hud`/`lighting` failed 4/4 attempts
  across three waves while `vista` installed warm in ~2.5 s. Wave 3 re-ran those scenarios under **fresh
  names and all passed**, which localises FLEET-2 to per-name/replica npm state rather than the matrix.

**Scaling numbers (`wall`).** Warm boot + install + build + preview ≈ 8–11 s per sandbox before a scenario
starts. Wave-2 scenario durations 26.7–113.5 s; whole 9-scenario wave at `--parallel 5` ≈ 8 min. Queueing
worked: with 5 of 8 slots held by settling wave-1 workers, wave-2 ran `--parallel 3` and queued the rest
(Group C measured a 3rd sandbox waiting 63–72 s for a slot) rather than breaching the cap.

---

## 5. Fleet bugs found at scale (this lane's, `FLEET-*`)

| ID | Symptom | Root cause | Fix |
|---|---|---|---|
| **FLEET-1** | Pixel oracles silently meaningless on warm snapshot | `WARM_OK` probed only chromium; a snapshot missing ffmpeg/ffprobe/imagemagick passes it, then every std/spread measurement and every encode is bogus | `WARM_PROBE_CMD` now requires ffmpeg **+** ffprobe **+** imagemagick. (Host is ImageMagick 6 `convert`, not IM7 `magick` — the same trap, caught locally.) `da03409` |
| **FLEET-2** | 8/10 wave-1 scenarios killed by npm `Exit handler never called!` | npm's **exit code is meaningless** for this crash (it can leave a complete tree); single `rm -rf node_modules` retry re-crashed on the poisoned cache | Retry ≤4×, accept purely on `node_modules/.bin/vite`, `npm cache clean --force` between attempts, dropped useless `--prefer-offline`; same accept-on-presence pattern for `playwright-core`. `c2e2bc6` |
| **FLEET-3** | `DaytonaConflictError: name … already exists` on any matrix **re-run** | Names are unique **and `delete()` is async**: the previous run's sandbox is still being reaped. Cost group A's `defias` | On conflict: delete the stale sandbox by name, poll ≤60 s for the reap, retry; raise loudly if the name is still held. `f6af3b2` |
| **FLEET-4** | Boot-isolation rule not on the wire | `?nosave=1` was injected in `run_playtest.scenario()`, but **`fleet.py` has its own detached launch path** and never calls it — the first live wave-2 launch went out **without** the parameter | Caught by reading the real command line, **not** my intent. Killed the live wave, deleted only my `qa-day-ii-*` sandboxes, patched `fleet.py`, relaunched, verified: `node /app/scenario.cjs http://127.0.0.1:4173/?nosave=1`. `7ac1d1d` |

FLEET-4 is the one worth keeping in the log as a lesson rather than a line item: a wave whose artifacts
describe a launch that did not happen is worse than no wave, because someone later quotes it as fact.

---

## 6. Sandbox hygiene

- Every sandbox created by this lane is named `qa-day-i*` (wave-1 `qa-day-i-*`, wave-2 `qa-day-ii-*`,
  wave-3 `qa-day-iii-*`), so ownership is provable from the account listing alone.
- `TEARDOWN VERIFIED: 0 of our sandboxes alive` in wave-2 and wave-3 `results.json`; independent
  `Daytona().v0.list()` reconciliation at finalize returned **`[]`** for `qa-day-i*`.
- Group A's report lists all 9 of its sandbox ids gone, including an orphan (`fc264593`) that a
  SIGINT-forced teardown missed — identified as theirs from a recorded stderr line and deleted by exact id.
- **One verifier miss, recorded rather than smoothed over:** my teardown verification counted
  `qa-day-i-loot2` as gone while it was actually still alive; Group B had to hand-delete
  `ec0b9252-7f28-4a35-bb4c-a8ae18ff04b8`. So `teardown.verified` in a `results.json` is necessary but not
  sufficient — the **independent** `Daytona().v0.list()` sweep in §6 is the authority, and a teardown
  verifier that trusts its own delete call is exactly how an orphan would survive a "clean" report.
- **Container discipline:** no bare `pkill -f vite` / `pkill -f chromium` / `fuser -k` anywhere in this
  lane; only recorded PIDs were killed. When another lane's server was found on port 4173 (different
  bundle hash) this lane moved to its own port 4611 rather than touching their PID.
- Concurrency cap respected: total of this lane's live sandboxes never exceeded **8**.

---

## 7. Scenario-authoring rules this wave earned

1. **Drive a frame, do not hope for one.** Headless rAF is throttled to ~4 fps, so a passive
   `waitForTimeout` can screenshot a stale frame. A capture that depends on a state change must
   force a `renderer.render` (or wait on **counted rAF frames**, not wall sleep) after mutating state.
   This is B23's settling problem recurring under `setTimeOfDay`, and it is why every scenario here
   installs its own rAF counter in `addInitScript`.
2. **Never gate a verdict on one pixel statistic.** B2's false `LIKELY_FIXED` (§2) is the proof: a
   flatness test cannot see lettering. Any visual oracle needs either a second, differently-shaped
   statistic or an explicit "this lane cannot adjudicate" — and the heuristic's hint must be labelled
   a *hint* in the artifact, which `abbey_plaza` does and which I nonetheless still over-trusted.
3. **Read the declared contract, verify the runtime shape.** B27 turned a null into a fabricated
   regression; scenarios now read the authoritative runtime object and emit the gap as data.
4. **A three-valued field must be force-present.** `save_isolation` and `sentinels` now default to an
   explicit `not-recorded`/`not-harvested` string, so an untested thing cannot be misread as a pass.
5. **Confirm you are serving the build you think you are.** A foreign lane's preview was already
   listening on port 4173 with a different bundle hash; this lane validated the served asset hash
   against its own `dist/` and moved to its own port rather than killing a PID it did not own.

---

## 8. What this wave does NOT cover (no silent gaps)

1. **B5 (ground)** — no oracle; needs a scenario that isolates terrain material/lighting.
2. **B7 (abbey proportions)** — my oracle measures flatness and luminance, not geometry.
3. **`sentinels`** — ring absent at this SHA; rows say `not-harvested`, which is not "clean".
4. **`save_isolation` for other authors' scenarios** — force-defaulted `not-recorded`; the three
   scenarios this lane owns carry the real `NOT-ENFORCEABLE` assertion.
5. **Quest-chain completion** — no wave-2 scenario accepts → completes → turns in a chain end-to-end,
   which is exactly the P0 the three phase timeouts (`C7-mcbride` 110 s, `C8-combat` 170 s,
   `C9-levelup` 154 s, all `wall`) point at. That needs a dedicated Round-2 chain scenario.
6. **`hud_suite` / `lighting_daynight` at `e1d91d2`** — killed by FLEET-2 and never re-run before the
   freeze, so B4/B9 have an AFTER half but no BEFORE half.
