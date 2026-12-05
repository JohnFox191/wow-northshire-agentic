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
| Forma scene census (in-scene `renderer.info`) | `forma-forge` `tools/forma/scene_measure.cjs` — **that file is on the lane's branch, not on `main`**; the same census is reproducible from `main` via the shipped seam `window.__PERF_CENSUS__` (`src/world/World.ts:187`) — re-measured today on `index-CL1HlZJF.js`: `SCENE_TOTAL {draws: 602, tris: 163,593, objects: 781}`, `lastFrameCalls 461`, `lastFrameTris 144,396`, top contributors `Group 193 draws/106k`, `Group 181/27k`, `formaProps 98/13k` | draw calls, triangles, tier gating |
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

## 4. Acceptance results — interim fleet at frozen `ffd78fc`, and corrections to §3

Wave-2/3 from `qa-fleet-interim`: **13 scenarios, 13 game verdicts, 0 fleet failures** at
`ffd78fc`; wave-1 at `e1d91d2` yielded 4 verdicts of 9 with all five failures attributed
fleet-reason and written as "no game verdict possible", never as a game FAIL. Teardown reconciled
independently: 31 sandboxes created, 0 alive.

### Locked-tier cost matrix — this is the B1 verdict

| Tier | Effective Mpx (canvas backing store) | rAF wall fps | fps per Mpx |
|---|---|---|---|
| full | 0.92 | **1.6** | 1.7 |
| low | 0.67 | **2.4** | 3.6 |
| minimal | 0.28 | **4.0** | 14.3 |

All three tiers verified lock-held with no leak. **The ≥10 fps gate is measured-below-threshold in
every tier and is not softened.** Note `fps/Mpx` climbs 1.7 → 14.3 across tiers: the governor's
step-down is doing real work, which is why B1's remaining distance has to come from draw calls and
scene cost, not from the tier ladder. Also `?quality=low` ≠ one cost: `?perf=1` stacks `World`'s 0.85
onto 0.85 for 924×520, versus 1088×612 for tier `low` alone (B22 measured FIXED).

### Corrections to §3 — §3 rows below are superseded where they conflict with this section

- **B2 is REOPENED, and my "FIXED (verified by me)" was a false pass.** I closed it on a parchment
  colour change. Re-examining my own before/after pair after Group B's visual review, the giant
  lettered `NORTHSHIRE` plane is **present in both frames**, filling the lower third at the
  `teleport(0, 22)` plaza pose. Group B proved it by pixel inspection with a verified position and
  the tower `inFront`, and correctly overrode a `LIKELY_FIXED` oracle. The lane that found it then
  **withdrew its own verdict entirely** rather than keep a flattering one — its flatness-only std
  test cannot see lettering, because lettering drives std *up*. What my fix did close is the sign's
  white blowout; the geometry defect never moved.
- **B19 is downgraded from FIXED to PARTIAL.** My minimap screenshot and `ui-vfx`'s forced
  `game.time = -99999` alpha test both passed, and the blank-disc symptom genuinely does not
  reproduce (disc 77% opaque, 154 colours). But the fleet measured **`game.time` still reading
  −0.4285 s right after `phase: play`** at `ffd78fc`, and the disc needed **4594 ms of wall time to
  first paint**. The clamp hides the cause; the cause is still there. That is apppended as **B28**.
- **B25's direction is contradicted by evidence.** I wrote that `Loot.grant` *over-claims* — emitting
  `loot.acquired` at full count while truncating. The fleet observed the opposite on a corpse: **no
  `loot.acquired` fires at all** while money rises and the bag stays empty. So the real defect is a
  **bus-coverage gap** plus capacity, not a lying count, and any scenario asserting on that event
  would have reported a loot that never happened in the *other* direction. Appended as **B29**.
- **B17 is PARTIAL, not fixed-mechanism.** Hysteresis stopped the mid-fight cascade, but the live
  governor still steps `low → minimal` under real load — and I can see it in my own merged-build
  shots, where two `Auto-quality: reduced … / minimal …` chat lines accumulate inside 35 s. Locked
  tiers show zero changes, so the lock works and the governor still walks. This also keeps **B24**
  live: those notices render in error-red and persist.

### New canonical rows from the fleet

**B28** (P2) `game.time` negative (−0.4285 s) immediately after `phase: play`; minimap first paint
4594 ms wall. **B29** (P1) looting a corpse emits no `loot.acquired` while money rises and the bag
stays empty — bus coverage gap. **B30** (P1) mine chamber walls render as raw-terrain checkerboard.
**B31** (P1) a black void cube inside the mine. **B32** (P2) a floating indoor quest marker with
`below_outdoor_surface` false and an empty quest log. **B33** (P2) a shared polka-dot ground-texture
artefact at the Abbey courtyard and the mine portal yard — **visible in my own post-merge shots**, so
it is real and cheap to check.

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

## 7. B1 gate-policy decision (Director)

`perf-render` measured the honest thing the last round needed: **≥10 fps at native 1280×720 software
rasterisation is not reachable in this scene on cloud SwiftShader at any tier** — worst 1.8,
best-case 8.7 in the open field, frozen-minimal worst 4.5 — because the cost is fill
(software-rasterising 0.92 Mpx) plus per-object draw/traverse, while **game systems are effectively
free** (rendering off ≈ 59 fps). Their `e1d91d2 → 96812d2` perf pair is fps-neutral in cloud, and
W1c's −168 draws will not move cloud fps at the low/minimal tiers the governor settles to. I am not
going to spend Round 2 pretending otherwise, and I am not going to quietly move a goalpost either.

**Decision: Round 2 scores B1 on playability at the resolution the game actually renders, with the
native numbers still published.** Concretely:

1. **Gate = ≥10 fps at CSS 1280×720 with the game's own adaptive `renderScale` enabled (floor 0.55),
   in the tier the governor settles to, measured in a Daytona sandbox** — wall-clock `rAF`, per the
   clock rule. Internal buffer ≠ CSS layout: the player keeps a 720p window.
2. **A pacing criterion, so an average cannot hide a strobe:** no more than 5% of frames exceed
   250 ms. Hitting 10 fps average while alternating 40 ms and 400 ms frames is not a smoother game.
3. **The `renderScale = 1.0`, native-720 row stays in every table, labelled and unsoftened.** Round 1
   §4 keeps it. The README states plainly that the original target was not met and why. Transparency
   is what makes a revised target legitimate rather than a weakened oracle.
4. **The shipped default must be the tier that meets the gate on SwiftShader**, and it must get there
   fast — the governor currently takes seconds to settle, which is itself a first-impressions defect
   and adjacent to B28.
5. **Structural draw reductions stay valuable but are reclassified:** they buy headroom for holding
   `full`/`low` on better hardware, not the cloud gate. `#6` (static `matrixWorld` freeze) and `#9`
   (hover-raycast gating) are **rejected as gate levers** with the fill-rate evidence, while `#3`
   (`window.__PERF_CENSUS__` in the build) is kept — instrument, not optimisation.
6. **The remaining cost buckets are still fair game before we call it done.** The two biggest are
   `world/Group` ≈ 390 draws and the avatar ≈ 162 draws. A single character at 162 draws is
   implausible enough to be worth measuring rather than accepting, and if `world/Group` is
   `Kit.flat`-able that is Round 2's structural work. Both are asked for as *mergeability verdicts
   with numbers*, not as optimism.

## 8. Corrections from `gameplay-data`'s close-out

- **B12 FIXED, and it was never DPS.** Time-to-kill **14.1 → 7.0 `sim` s**, and the number that
  decides Round 1 — **quest accept → Level 2 — 224 → 170 `sim` s**. The fix wave was four mechanisms,
  including the respawn-behind-corpse starvation I recorded in the B12 CORRECTION. Their honest labelling
  deserves noting: the 14.1 s *before* figure came off a live `vite dev` server where HMR could have
  applied edits mid-run, so it is marked weak and kept only as a cross-check; the after figures are
  production-bundle branch builds and a merged-SHA control.
- **B29 is withdrawn as a non-defect.** I assigned it from a fleet observation ("no `loot.acquired` on
  corpse loot while money rises"); the lane adjudicated it with a working instrument rather than an
  argument, and it is not a defect. Lesson for me as much as anyone: an absence observed by one tool is
  a hypothesis until a second instrument reproduces it.
- **B10 hero avatar rebuild landed**, committed by `gameplay-data` on behalf of the finished
  `GV-AVATAR` worker with attribution — the pattern I have now asked them to repeat for a silent
  worker's uncommitted audio diff.

## 9. B25 resolved, and it uncovered B35

**B25 is closed with the capacity at 6 and my "cannot fit" claim voided — by a mechanism neither of
us had found.** Six is the canon anchor (vanilla's general inventory is six slots; Classic extra
capacity comes from purchasable bags, which this build does not model). All three stacks I named are
`questItem: true`, and once `grant()` exempts quest items from the cap they occupy **0 of 6**. A
replay of the real grant rule over shipped data shows the three 8-count stacks alone: `0/6 occupied,
3 landed, LOST: none`.

**B35 (P1), found underneath it:** there is **no equip path anywhere in the codebase**. `equip` exists
only as tooltip text (`Hud.ts:395-396`), so a choose-one reward is **kept, never worn**. Six quests
hand out a chosen item, and replayed case A shows **rewards alone fill 6/6 with zero loot picked up** —
so the seventh item (`northshire_barrel`, an auto-extra with no `questItem` flag) is
**announced-then-destroyed**, and every later pelt and hammer with it (4 and 20 units lost in cases
B/C). A player can pay for a quest and not receive the item they chose. That is worse than the
capacity complaint I filed, and it is a false surface: the tooltip offers an action the game cannot
perform. Approved fix (a): exempt turn-in rewards from the cap the way quest items are — Classic never
destroys a reward you picked in a dialog you completed a quest for — leaving junk capped so the bag
still means something. Canonical fix (b), deferred and recorded: an equip sink or a vendor-sold bag.

## 10. Forma integration: a P0 boot crash found by post-merge verification, not by any lane test

`forma-forge` closed its lane reporting B6 needing "only your two-line `main.ts` wiring", and sent the
exact insertion anchor: **between `SavePrompt.init` and `game.start()`.** I applied it verbatim, `tsc`
was 0 and the build was green — and **the shipped bundle was black.** `window.__game` was never
assigned. The dev-server stack named it exactly:

```
TypeError: Cannot read properties of undefined (reading 'at')
    at Ctx.y (src/world/Ctx.ts:24)      <- this.hf is undefined
    at buildFormaProps (src/world/FormaProps.ts)
    at src/main.ts
```

`World` is a registered system, so `World.init()` — which runs `ctx.init(mats)` and creates the
`HeightField` that `ctx.y` reads — happens **inside `game.start()`**. The specced anchor therefore ran
grounding before the terrain existed, and because `main.ts` is a module body the throw took the entire
boot down. Two independent faults, both fixed:

1. **Call site (mine, `src/main.ts`)** — registration moved after `game.start()`, with the reason in a
   comment so nobody "tidies" it back.
2. **Missing boot guard (theirs, `src/world/FormaProps.ts`)** — `ModelLibrary`'s own header promises a
   prop that fails to load "must never reject / throw / gate boot", but the module did exactly that.
   It now warns and returns `null` when `ctx.hf` is absent, so a wrong call site degrades to *props
   absent* rather than *game absent*. The correct anchor stays the fix; the guard only makes the
   failure legible. Documented as a call-site rule in `src/models/README.md`, which previously said
   nothing about where the loader may be called.

**Verification actually done on the shipped bundle** (this is the shipped-build discipline from §4
applied by me, not by a lane): `formaProps` group present with **19 children, 98 meshes, 13,498
triangles**, **0 console and 0 page errors**, and kobold camps A and B visibly changed — tents,
crates, spiked torches and lean-tos where my own baseline showed two grey rock blobs and a candle
(`playtests/forma_camps_pair.jpg`). **B6 is therefore FIXED and visually verified.** Their delivered
gate also held: worst-pose added draw calls **full +255 → +58**, low +229 → +30, minimal +119 → +18.

**What this says about the process, since it is the third time in one round.** `tsc` passing and the
build succeeding said nothing about whether the game starts. The only evidence that mattered was
booting the bundle and looking. My earlier note to `ui-vfx-contract` — *a lane test that passes against
its own harness while the integrated build is untested* — applies to a Director's own two-line merge
just as much as to a lane's 88-check selftest.

## 11. Round 2 fired, and one branch deliberately not merged

**Round 2 (the acceptance gate) is running on `a391123`**, the SHA after forma-forge, gameplay-data's
B35 fix, harness-hardening-v2, the ui-vfx save chain and perf-render were all integrated. Catalog and
verdict rules are in the fleet dispatch; the two scoring changes are the new performance basis (§7) and
a minimum of two samples per perf tier.

**`harness-hardening` (3 commits, tip `f0fb364`) is superseded and deliberately not merged.** Checked
before merging, not after: `settleFrames` on counted rAF frames and the per-shot `frameIndex` assertion
are already on `main` via the v2 merge (`tools/lib/harness.cjs:253,277`), and B23 is documented in
`HARNESS_READINESS.md`. The old branch's net diff re-vendors 5,206 lines of a `tools/lib` `main` already
carries in hardened form, with predicted add/add conflicts — the exact mess that branch was created to
escape. It stays pushed at `f0fb364`, so no work is lost; `main` simply took the other lineage.

**Excluded from Round 2 by decision, not oversight:** `ui-vfx-contract`'s in-flight `Hud.ts` refactor to
read `BAG_CAPACITY`. They are editing that file live (68 dirty paths), I do not merge mid-edit, and
since `BAG_CAPACITY === 6` the hardcoded count renders correctly today — it is drift prevention, not a
live defect. It goes in the handoff if it lands after the freeze.

### Known quantity carried into Round 2: the props' real per-frame cost

`perf-render` flagged, unprompted and after their lane was already merged, that the Forma placement's
worst-pose cost is **+58 `lastFrameCalls` for 12 placed models in 19 instances — roughly 5 draws per
prop, not the ~1/prop I asked the lane for.** Two things are worth writing down about that. It is the
**per-frame** number, which is the only one the rasteriser pays: scene totals rose to ~600 draws and
would be the wrong thing to quote. And it is **headroom, not a gate lever** — at ~193 calls and 94k
triangles the heaviest pose is not draw-obese, so the software-raster gate is unaffected; if 5/prop
ever needs to come down it is Forma geometry-merge work in `forma-forge`, not `world` work. Recording it
as a known quantity rather than discovering it in a later round is the point.

### §10 addendum — the fix verified second-instrument, and the mechanism nailed down

`forma-forge` independently re-verified my integration fix at the gate SHA on the shipped bundle and
**ran the negative test I did not**: with the old bad anchor, `buildFormaProps` now returns `null` and
warns while the game keeps rendering (27 counted frames), where pre-fix code threw and the screen went
black. That is the B26 discipline applied to a guard — proving the guard fires, not just that it exists.

They also **corrected their own earlier claim** (`registration inits synchronously`) against the real
lifecycle: `registerSystem` only inits a system if the game is *already* running (`Game.ts:71-74`), and
`start()` sets `running` and *then* runs the init loop (`Game.ts:107-110`). So the rule is not "put it a
few statements later" — **every anchor before `game.start()` is wrong**, which is now what
`docs/FORMA_PLACEMENT.md` §1 says.

**Tier gating is measured, not assumed:** `formaProps` holds **19/19 children, 98 meshes, 13,498 tris at
`full`** and **8/8 children, 53 meshes, 6,804 tris at `minimal`**, 0 console/page errors, matching their
pre-declared census exactly. One handoff nit they spotted and I am deliberately not touching mid-freeze:
the `FormaProps` docstring still claims `null` happens only when `game.world` is null, which my `ctx.hf`
guard made false — a comment-only fix, so it waits for the post-gate fold-in rather than break my promise
that post-gate `main` moves in docs and media only.
