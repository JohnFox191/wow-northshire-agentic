# Round 1 — Director's Review (DRAFT: filling in as evidence lands)

Frozen build under test: **`ffd78fc`** (all wave-2 sandboxes; no straddle). Wave-1 comparison
build: **`e1d91d2`** (pre-W1b, pre-B4). Status of this document: §1–§3 and §6 are written on
evidence already in hand; §4 cells marked ⏳ are waiting on the wave-2 fleet artifacts and
`perf-render`'s locked-tier matrix, expected ~20:15–20:30 UTC.

## 1. Method and provenance

| Evidence | Source | Admissible for |
|---|---|---|
| QA wave-2, 9 scenarios in Daytona at `ffd78fc` | `qa-fleet-interim`, branch artifacts + `sandbox_ledger` | fps, pixels, oracles, telemetry |
| QA wave-1 re-run at `e1d91d2` (before-pair) | same | before/after visual pairs |
| Locked-tier cost matrix + live auto-tier settle | `perf-render` (`perf_locked` + `perf_tiers`), Daytona | the B1 performance verdict |
| Director 7-scene CDP re-shoots | `playtests/director_baseline`, `director_baseline_w1b`, `director_b2fix`, `compare_pairs.jpg`, `b2fix_pairs.jpg` | **stills only** |
| Forma scene census (in-scene `renderer.info`) | `forma-forge` `tools/forma/scene_measure.cjs` | draw calls, triangles, tier gating |
| The pre-migration session's official run | `playtests/round1/` (`47e03b0`) | **only** its three phase timeouts — see `docs/ROUND1_EVIDENCE_AUDIT.md`, finding B26 |

Two standing rules bind every number below. **(a) Three-reason attribution:** each failure is
game-reason, fleet-reason, or harness-reason, and only the first counts against the game.
**(b) No host fps:** this box runs 24 cores at load average ~84 with several live SwiftShader
chromium instances; my own re-shoot read p50 2.2 fps where the same script had read 4.1 an hour
earlier. Frame rates come from sandboxes. Still images, `renderer.info` censuses, draw counts and
pixel stats stay admissible on-host.

A third rule, issued after `qa-fleet-interim` measured a kobold **`swing_median` of 3879 ms of wall
time while the in-game swing timer reads 2.0 s** (the `dt` clamp makes the two diverge ~2× at
SwiftShader frame rates): **every timing claim names its clock** — `wall` (`performance.now()`: what
the machine experienced), `sim` (`window.__game.time`: what the player experienced, frame-rate
independent), or `frames` (counted rAF ticks: screenshot/DOM settling). Gameplay pacing, kill time
and accept→Level 2 are `sim`; harness budgets, phase timeouts and sandbox setup are `wall`; settling
is `frames`. Comparing a `sim` observation against a `wall` threshold changes the answer by ~2×,
which is precisely how B12's stale premise survived this long.

## 2. Round-1 verdict as it stands

**Not passing yet.** Two P0 gates are open and both are known, measured, and have fixes in flight:

1. **B1 — frame rate.** Gate is ≥10 fps sustained on SwiftShader; the last clean measurements are
   p50 ≈ 4.1–4.2 on-host and 2.4 idle / 3.5 walking in-cloud. `perf-render`'s own census says the
   world's headroom is ≈ zero, because `world-fix-1` spent the ~150–250 structural draws its
   optimisation pass had recovered. The recovery routes are the W1c flat pass, the `perf-cut-1`/
   `perf-cut-2` harvest, and Forma's tier-gated props.
2. **Can a player finish the quest chain?** Three consecutive phase timeouts in the only completed
   end-to-end attempt — 110 s at McBride, 170 s in combat, 154 s at level-up, chain never completed.
   This is B12 (unkillable 65 hp kobold), B14 (`Digit1` silently toggling auto-attack off), B1
   (wall-clock cost of scripted action at ~4 fps) and movement feel (T-C2) presenting as one
   symptom. It is the question the demo lives or dies on.

Everything else is either fixed and verified, or P1/P2 polish.

## 3. Findings register — current status

| # | Sev | Status at `ffd78fc` | Basis / what closes it |
|---|---|---|---|
| **B1** | P0 | ⏳ **OPEN** — unfixed, gate failing | Closes only on the locked-tier matrix + live settle row from Daytona |
| **B2** | P0 | **FIXED (verified by me)** | Sign parchment warm-tan multiply; `b2fix_pairs.jpg` shows a legible `NORTHSHIRE` board. Residual "wall close-up" at that teleport is **B15**, not B2 |
| **B3** | P1 | **FIXED (verified by me)** | Root cause was the mine's atlas-UV bug, not lighting: legible timbered portal, flagstones, lamp glow. std 0.075 → 0.089 |
| **B4** | P1 | **FIXED (merged)** | Warm golden key light, greens preserved; pending wave-2 `lighting_daynight` confirmation once B20 lets it be driven |
| **B5** | P1 | ⏳ in `perf-render`/`forma-forge` scope | Needs a wave-2 ground close-up |
| **B6** | P1 | ⏳ in flight | `forma-forge` `kobold_camp_pack` at the two empty `koboldCampA/B` clearance circles — cheapest big win in the zone; first after-shot expected with their merge |
| **B7** | P1 | **PARTIAL** | Ashlar coursing + lancet glass landed; rose window still dominates a small gable from the spawn approach — the seated rotunda is not legible where players actually look |
| **B8** | P1 | ⏳ in flight | New `bridge_shot` scenario with a **quantitative** blue-vs-green water signal, not an opinion |
| **B9/B16** | P1 | ⏳ in flight | `ui-vfx-contract` HUD-frames lane; before-crops captured |
| **B10** | P2 | open, `gameplay-data` | Avatar fidelity |
| **B11** | P2 | **FIXED** | Version string now moves with the build (`window.__northshire.version`) |
| **B12** | P1 | ⏳ in flight, **premise corrected** | My cadence premise was stale (`SWING_TIME` already 2.0). Leading real cause: **respawn serialised behind the corpse** (`CORPSE_SECONDS = 25`, countdown starts only at `vanished`) starving 8-count objectives — plus B14. Must report **seconds from accept → Level 2** |
| **B13** | P1 | ⏳ in flight, high confidence | `save.ts` (1,241 lines) + `SavePrompt` + reload roundtrip self-test green expected ~19:50; then my `main.ts`/`types.ts` integration |
| **B14** | P1 | ⏳ in flight | `Digit1` toggling auto-attack which ships ON |
| **B15** | P1 | ⏳ in flight | `teleport(x,z,opts)` pitch/distance re-seat + `frame(target)` |
| **B17** | P1 | **FIXED (mechanism, merged)** | Two-way hysteresis, 5 s dwell, one notch, `?tier=&lock=1`. Any cascade in wave-2 is now a *regression*, not the old finding |
| **B18** | P1 | ⏳ in flight | 12 m vineyard camp pull radius |
| **B19** | P1 | **FIXED (verified twice)** | `dt >= 0` accumulator clamp + time seed (root cause named at `4a3965a`). My shot: minimap renders in the spawn vista. Independent confirmation: `ui-vfx` panels lane forced `window.__game.time = -99999` and measured **disc centre `alphaAvg` 255** after ~1.4 s of counted rAF frames (`panels_after_minimap_timedefend.png`). No UI-side clamp needed |
| **B20** | P1 | **FIXED (verified by me, merged `db93072`)** | `setTimeOfDay(t01)` keyframe driver. I ran their `tools/perf/daynight_proof.cjs` against my own build: **golden-hour no-op=true, determinism=true, driver-works=true ⇒ PROVEN**, byte-identical `0.22 → 0.5 → 0.22` sweep. Identity holds *by construction* because Sky and World each snapshot their own shipped B4 state. Zero added draw calls. Unblocks `lighting_daynight` |
| **B21** | P2 | **Decided + in flight** | Read-only Character Info panel, **no paperdoll** — `ItemDef` has `equip` but no equipping system, so a paperdoll would be a false surface |
| **B22** | P2 | **FIXED (merged)** | `?quality=low` wired to `setTier`; makes the locked-tier matrix meaningful |
| **B23** | P2 | ⏳ in flight | rAF settling for screenshots (frames composed from before a state change) |
| **B24** | P2 | open | Auto-quality downgrade prints as a **red** General-tab chat line and persists across scenes; red is reserved for errors/death in Classic |
| **B25** | P1 | **New, split-owned** | `BAG_SLOTS = 6` vs three concurrent 8-count quest stacks, and `Loot.grant` **silently truncating while still emitting `loot.acquired` at full count** — an event that lies. `ui-vfx` renders slot count *from* the loot system; `gameplay-data` fixes capacity + the event |
| **B26** | P0 | **New, harness** | A telemetry-less run published a 46-row verdict (0 events, 0 fps samples); the rAF sampler is gated behind the `__game.bus` tap. See `docs/ROUND1_EVIDENCE_AUDIT.md` |

## 4. Acceptance results

⏳ Wave-2 fleet table + locked-tier matrix land here. Rows will carry game / fleet / harness
attribution and, for anything event- or rate-based, `UNMEASURED` rather than `FAIL` where the
measurement was absent — that discipline is B26's fix and I am applying it to my own table too.

## 5. Round structure decision — recorded because it changes what each verdict means

Round 1 is frozen at **`ffd78fc`**, and I am keeping that freeze even though five lanes are about to
land fixes for findings Round 1 is still reporting as open. The reason is honesty, not convenience:
`ffd78fc` already has B2/B3/B4/B17/B19/B22 verified and the fleet is staged against it, so wave-2
produces a **measured before-snapshot** that pairs cleanly with my baseline shots and with Round 2.
If I let the freeze slide to catch each merge, every row in §3 becomes "partially fixed on a later
commit" and nothing is measurable.

Consequences I am accepting out loud:

- **Round 1 is a measurement round, not the acceptance gate.** Most of §3 will read "fix in flight"
  at publication. That is expected, and it is stated here so nobody mistakes Round 1 for a failed
  ship gate.
- **Round 2 is the acceptance gate**, run on the merged post-fix SHA, and it must be able to mark
  B1 and quest-chain completion FIXED or say precisely why they are not.
- **An integration smoke wave sits between them.** Five lanes landing in one hour on a rendering
  budget that is currently ≈ zero headroom is exactly when a regression hides. So immediately after
  integration I run a small wave (hero shot, abbey, mine, kobold camp, `perf_locked`, one
  quest-chain run) against the merged SHA — before Round 2 — to catch a fix that broke something
  else. Round 2 then re-measures the full matrix.

## 6. What Round 1 must report honestly even if the fixes land

- **Persistence ships or it does not.** Until B13 merges, no save exists; a several-minute quest
  chain with no persistence is a real design gap, not a missing feature.
- **`save-isolation: NOT-ENFORCEABLE (pre-B13 build)`** appears in every wave-2 artifact by
  construction (`git grep` at `ffd78fc` finds no `save.peek`/`nosave`/`SAVE_KEY` surface). Recorded
  out loud rather than passing quietly.
- **Tier-contaminated history.** Every fps number taken before the hysteresis merge is
  tier-contaminated, including several of my own. They stay in the record, labelled.
- **One measurement lesson worth keeping:** a load-average of 84 fooled *me*, the Director, into
  reading a 2× regression that did not exist. Any future round keeps the sandbox-only fps rule.
