# QA Round 2 — Acceptance-Gate Fleet Report

**Gate SHA:** `a391123` · **Build class:** `merged SHA` (the merge of the gm `hours→t01` fix into `main`; *not* a branch tip)
**Evidence tier:** Daytona sandboxes, warm snapshot `wow-pt-warm-08007833a9`, Chromium/SwiftShader WebGL2, CSS viewport 1280×720
**Waves:** `r2x1` (7 rows) · `r2x2a` (5) · `r2x2b` (3) · `r2x2c` (2) · `r2y1` (4) · `r2z1` (2) — 23 sandbox rows, ≤7 concurrent, every wave `TEARDOWN VERIFIED`
**Author:** QA fleet lane (`qa-fleet-interim`), driven autonomously. Today: 2026-12-05.

---

## 0. Verdict

> **The gate fails on its own stated criterion. This build should NOT ship as the first-zone demo.**

Two independent Daytona samples on the gate's own basis (adaptive `renderScale`, governor free to settle,
floor 0.55) measured **4.3 fps and 4.6 fps at 1280×720**, where the criterion is **≥10 fps**; pacing came in at
**27.1 % and 23.8 % of frames over 250 ms** against a **≤5 %** criterion. The two samples agree, they agree with
the duplicate runner's earlier 5.5 fps row, and the number is not a rounding artefact — it is a factor of two short.

The round is nonetheless **DECIDABLE**: every P0 row produced an instrumented measurement, and the failure is
attributed to a mechanism (§3) rather than asserted as a mood. Everything else in the round is either green or
carried with a number attached. What is *not* green is not hidden: §10 lists what this round refuses to claim.

| | |
|---|---|
| Gate criterion | ≥10 fps at CSS 1280×720 on the adaptive basis, and ≤5 % of frames over 250 ms, in Daytona |
| Measured | 4.3 / 4.6 fps · 27.1 % / 23.8 % over 250 ms · tier settled to `minimal`, renderScale 0.55 → 704×396 = 0.28 Mpx |
| Samples | 2 (rule: one sample is no verdict) |
| Attribution | Fill-rate ceiling in a CPU rasteriser, not game logic (§3) |
| Consequence | The criterion as written is not met. Shipping would mean re-writing the criterion, and this round's whole discipline has been not doing that. |

---

## 1. How to read a row in this report

Every row carries the same five fields, because a verdict without them is a rumour:

* **`verdict`** — `PASS` / `FAIL` / `INCONCLUSIVE` / `UNMEASURABLE`. A row I could not measure is not a row that found nothing.
* **`build_sha` + `build_class`** — `a391123` / `merged SHA` on every row in §2–§9, with the wave's `tarball_sha256` (`4bc2969500…`).
* **`clock`** — every timing says which clock it is on. **`sim`** = `window.__game.time` (clamped `dt`), **`wall`** = `Date.now`, **`frames`** = rAF-count. A sim second is not a second.
* **`attribution`** — `game`, `harness`, or `environment`, with the evidence that chose it.
* **pose / probe scale** — a still names its camera pose, says whether a player stands there, and states whether the number came from a crop. **Probe-scale numbers are never quoted as "what a player sees."**

Standing rules honoured: `?nosave=1` + `assertFreshBoot` on every boot; sentinel drain before judgement; fps
counted as gate evidence **only** in Daytona (on-host fps in this round is labelled harness-only); teardown in
`try/finally` + `sb.delete()` with an independent created-vs-alive reconciliation (`tools/qa/reconcile_sandboxes.py`)
after each wave; `src/**` untouched; no merges; no video over 15 MB.

---

## 2. The gate numbers

### 2a. Adaptive basis — *this is the gate basis*

| sandbox | tier settled | renderScale | effective Mpx | idle fps | walk fps | % frames >250 ms | governor's own fps | verdict |
|---|---|---|---|---|---|---|---|---|
| `qa-day-x-adapt-a` | `minimal` | 0.55 | 0.28 | **4.3** | 4.7 | **27.1** | 5 | **FAIL** |
| `qa-day-x-adapt-b` | `minimal` | 0.55 | 0.28 | **4.6** | 4.9 | **23.8** | 6 | **FAIL** |

Both sandboxes descended `full → minimal` within **4.6 wall-s** of boot (the governor works, and it announces
itself: the HUD logged `Auto-quality: reduced (render 85% …)` then `Auto-quality: minimal (render 55% …)`), and
the governor's self-reported 5–6 fps agrees with my wall-clock rAF measurement of 4.3–4.6 fps to within its own
rounding. There is no measurement disagreement hiding in the tier machinery: the game is slow and knows it.

### 2b. Native basis — renderScale pinned to 1.0, unsoftened

| sandbox | tier | Mpx | median idle fps | % frames >250 ms |
|---|---|---|---|---|
| `qa-day-x-native-a` | full | 0.92 | **1.6** | 100 |
| `qa-day-x-native-b` | full | 0.92 | **1.7** | 100 |

Published deliberately unsoftened. This is what a real GPU would actually be asked to fill: 0.92 Mpx every frame,
with every single frame in the sample taking longer than 250 ms in a CPU rasteriser.

### 2c. Locked basis — governor frozen per tier via `?tier` (a cost matrix, not a gate row)

| tier | Mpx | fps (`locked-a`) | fps (`locked-b`) |
|---|---|---|---|
| full | 0.92 | 1.7 | 1.6 |
| low | 0.67 | 2.4 | 2.4 |
| minimal | 0.28 | 4.3 | 4.1 |

These two rows carry `verdict=PASS`, and **PASS here means the tier lock held and every tier produced frames**
(`all_tiers_stayed_locked: true`). It is not a performance pass. Their own gates field says so:
`pacing_within_5pct_over_250ms_locked_basis: false`, scoped in the row itself to the locked basis.

---

## 3. Attribution: the ceiling is fill-rate, not the game

The honest question behind "is it 4 fps" is *what kind* of 4 fps. Fifteen samples across all three bases and all
three tiers, with fps multiplied by the pixel count being filled:

* `fps × Mpix` spread across every sample: **1.76×** (0.28 Mpx → 4.1–4.6 fps; 0.67 Mpx → 2.4 fps; 0.92 Mpx → 1.6–1.7 fps)
* fps range overall: **1.6 → 4.6**, i.e. **2.9× while pixel count moved 3.3×**

A pipeline bound on game logic (sim, AI, animation, script) would be roughly **flat** against `renderScale`.
This one tracks pixel count almost proportionally, which is the signature of a **rasterisation-bound** pipeline —
here, SwiftShader, a CPU software rasteriser with no GPU behind it.

Two consequences, stated separately on purpose:

1. **This does not indict the game's geometry or logic.** Nothing in this round shows the draw list too heavy for
   real hardware. It shows that in the tier this project chose for gate evidence, the build cannot reach 10 fps.
2. **And it does not excuse the build either.** Extrapolating the measured fill-rate slope, reaching 10 fps in
   Daytona needs ≈**0.12 Mpx**, i.e. `renderScale ≈ 0.36` — **below the shipped floor of 0.55**. The floor is a
   visual-quality decision, not a performance guarantee, so the criterion cannot be met by the governor trying harder.

If the project wants a GPU-basis gate, that is a *criterion change* and belongs to the Director, not to a QA lane
that discovers it inconvenient mid-round. My recommendation is in §11.

---

## 4. Defect ledger

| ID | Row / scenario | Verdict | Evidence tier | One-line finding |
|---|---|---|---|---|
| **B1** | `perf_adaptive` ×2 | **FAIL** | Daytona | 4.3 / 4.6 fps at 1280×720 adaptive vs ≥10 fps; 23.8–27.1 % frames >250 ms vs ≤5 % |
| B1-native | `perf_native` ×2 | PASS (row scope) | Daytona | 1.6 / 1.7 fps at renderScale 1.0, 100 % frames >250 ms — published unsoftened |
| — | `perf_locked` ×2 | PASS (row scope) | Daytona | tier lock holds; full 1.7→minimal 4.3 fps |
| gm `hours→t01` | `lighting_daynight` | **PASS** | Daytona | 9/9 in-domain hours exact vs the canonical lever, `CONVERSION_CORRECT`; golden re-apply an exact no-op |
| Forma props | `forma_props` | **PASS** | Daytona | 19 children / 98 meshes / 13,498 tris at default → 8 / 53 / 6,804 at `minimal`; cost **+45** last-frame draws |
| Boot | `boot_check` | **PASS** | Daytona | 0 console/page errors, save isolation enforced, sentinels clean |
| **B2** | `b2_lettering` | **NOT-A-DEFECT (pose artifact)** | Daytona | board 3.6×1.5 m at (0, 3.97, 28.42); projected width 284.9 px @9.29 m vs 103.7 px @25.26 m, inverse-distance predicts 104.8 px |
| **B8** | `regression_stills` | **OPEN (measured)** | on-host (gate build) | water measured **inside its own projected rectangle**: b−g = **−0.032** → not blue |
| **B33** | `regression_stills` + `dot_pattern.py` | **PASS (fixed)** | on-host | detector validated against a planted lattice (recovered 66.2 px, strength 2689 vs noise 284); **no significant ground lattice** on Abbey plaza, mine yard, or mine chamber |
| **B35** | `b35_bag` | **PASS** | Daytona | reward survives a full bag (6→8 entries), exemption demonstrated, HUD slots == `BAG_CAPACITY` 6 |
| **B38** | `b38_loot` ×6 | **OPEN (intermittent)** | Daytona + on-host | 4 of 14 verified clicks dropped at the queue→`openLoot` boundary (§6) |
| **B39** | `regression_stills` | captured, not reproduced | Daytona | at both measured overlap points **the window wins** (§8) |
| **B12 / core loop** | `core_loop` | UNMEASURED at this frame rate (arithmetic says completable) | Daytona | §5 |
| B30/B31/B32 | `regression_stills`, shot **alive** | B30 **PASS**, B31 **PASS**, B32 **INCONCLUSIVE (instrument failed)** | on-host (gate build) | §12a: 0 lattice detected · 0 black-material meshes + 0.93 % frame near-black · one marker on screen indoors but the objective-projection discriminator threw |
| **B3** | `regression_stills`, alive | **PASS** | on-host | frame mean 0.184 (a death screen reads ≈0.06), entrance σ 0.0538 |
| L2 survivability | `l2_survivability` | UNMEASURABLE (driver could not hold targets) | on-host | 0 deaths in 20 engagements, 224 damage taken total; 17/20 lost-target; camp phase never reached (§12b) |
| B34 | `regression_stills` | still, human review | — | labelled a **probe pose** (nobody walks aiming at the sky) |
| B17/B24 | `regression_stills` | PASS (observed) | Daytona | 3 governor steps in-shot, both step-downs announced in the HUD |

---

## 5. The P0: is the loop completable — and was it *earned*?

The Round-1 harvest answered this with `gm.grantXp`, i.e. it answered "is the loop completable" by granting the
end state. Its kill detection also watched `state().target`, which the game **clears on death**, so that row
could not have seen a kill even if ten had happened. I rewrote the row to earn the level: XP from real kills only,
`grantXp_used: false` asserted (not hoped for), deaths detected off the snapshot's mob list (`alive`, not the
target slot), per-kill XP attributed from the player's own counter, auto-attack **asserted** before and after
each engagement rather than "recovered" with a keypress (B36: `Digit1` is Charge, so the old AA-recovery press
was firing an ability).

What the fleet measured in `qa-day-x-core` (`r2y1`, Daytona):

* **3 real kills**, each **6.02 sim-s** of engagement, each paying **35 XP**; the quest paid **40 XP**.
* Level 2 needs **400 XP** → **≈11 kills**. That is **≈66 sim-s** of pure combat: the economy is sufficient.
* Level 2 was **not reached** inside any sandbox: at ~4 fps a kill costs ~87 **wall**-s, so 11 kills is ~16 min of
  combat, beyond any budget I can justify per sandbox.
* **Attribution: harness/environment, not game.** The row publishes the arithmetic rather than a bare UNMEASURED,
  so a reader can tell a frame-rate limit from a pacing problem: `xp_arithmetic` (35 xp/kill, 11 kills, 400 needed).

`r2z1` is running two more samples with targeting fixed (§9.6) and an 820 wall-s budget; if either reaches level 2
by kills alone, this row becomes a genuine PASS and §0's wording about the P0 is upgraded. **The gate verdict in
§0 does not depend on it** — B1 already decides the round either way.

**Cross-check, and the guard-rail on it.** The Director's own B12 row reached level 2 in **54.5 sim-s** using
real combat plus a documented `grantXp` top-up on the same `CombatSystem.addXp` path. These do not refute each
other: B12 is a **stopwatch on a short two-quest chain with a top-up**, mine is a **kill-only measurement of the
XP economy**, and the 170 sim-s figure is a **model built from measured primitives** for the *full* chain.
Quoting any one of the three against another as a contradiction is the exact category error this round spent
itself eliminating.

---

## 6. B38 — why I am not closing it, with the trace

The Director closed B38 as a harness defect after reading `Combat.ts:326` (pick sphere built at `m.pos.y`, which
`Enemy.ts:206` pins to terrain height → a harness `y = 0.35` was underground). That is a real code fact about a
real driver's mistake. It is not what my clicks experienced, and I would rather be corrected by the code than by
the register, so the row now traces the chain link by link instead of reporting a symptom:

**14 instrumented clicks across 6 sandboxes. Every one of them: inside the viewport by ≥40 px, the event
delivered to `#game<canvas>` (capture-phase counters), the projection demonstrably *settled* (Δ≤3 px sampled
350 ms apart — so "you clicked where the corpse used to be" is excluded by construction), and the game's own
`Combat.pick(nx, ny)` at the clicked NDC returning `{type:'corpse', id:'kobold_vermin_1'}`.**

| outcome | n | what the trace shows |
|---|---|---|
| Window opened | 4 | `handleClicks` → `openLoot(mob)` → `#loot-window` class flips to `panel loot-window` |
| Legitimate `Empty.` | 6 | `openLoot` ran and said `Empty.` — correct per `Loot.ts:150`, which requires `looted && copper ≤ 0 && drops == 0`, i.e. these corpses had already been looted earlier in the same sandbox |
| **Dropped** | **4** | **LINK 2: `handleClicks` saw the queued click, `Combat.pick` at that point returns the corpse, `openLoot` was never called, and no `Empty.` was said** |

Two things kill the comfortable explanations:

* **Not aim height.** I turned the Director's mechanism into a falsifiable test — three deliberate aim heights
  per corpse: 0.02 m (where the sphere is centred), 0.25 m (torso), 0.6 m (head). The failures do not correlate
  with height: `dy = 0.25` both failed (sandboxes a–c, e) and succeeded (f, g), and ground level never fixed a
  failure. `mechanism_test: "heights do not separate"`.
* **Not distance.** `Enemy.corpseAt(id)` (`Enemy.ts:568`) has **no distance filter** — only `!alive && !vanished`.
  The E-interact control (`Combat.interactNearest` → `nearestCorpse(3.4)`) opened the window when the corpse was
  1.7 m away.

The pattern that *does* survive: in **4 of 6 sandboxes the first click on a freshly created corpse was the one
dropped**, and clicks after it behaved. So the defect is at the boundary between the queued click and `openLoot`
— most plausibly the pick being re-evaluated at queue-drain time (a different entity winning, or the queue entry
being consumed by a state change) rather than at click time, which is where my `Combat.pick` read is taken. I
cannot separate those two from outside, so I name the boundary rather than pretend to the line number.

**Recommendation: keep B38 open at P2, with `chain_trace` and `failing_link` per attempt in
`playtests/round2/fleet/`.** Reporting an intermittent defect as a *rate* (4/14, first-click-fresh-corpse) is the
only honest form: one run of either sign is not a verdict, and this row has produced both.

---

## 7. B2, restated as arithmetic

The Director closed B2 by shooting three poses and finding the "defect" was the pose. I agree, and I have made
the agreement checkable without anyone's taste in lettering:

* The board is located by **geometry signature** (a 3.6 × 1.5 × 0.12 m box, `Abbey.ts:303`), not by name — its
  mesh name is `abbey_22` and its own transform is the identity, because it is **merged** into the Abbey geometry.
* Measured world bbox centre **(0, 3.97, 28.42)**; three poses derived from that measurement (2 m / 8 m / 18 m
  south along the walked approach lane, each labelled with whether a player stands there).
* Projected width falls **284.9 px → 103.7 px** as measured distance rises **9.29 m → 25.26 m**; inverse-distance
  predicts **104.8 px**. Agreement inside 1 %. Standing under a sign makes the sign big; nothing in the shipped
  geometry is wrong. **Residual: P3 framing nicety at most**, and it has been carried as a P1 for three rounds on
  the strength of one pose.

And the reason this row is now a distance test rather than a pixel test: **no std/detail oracle appears in this
verdict.** In Round 1 a flatness/colour/presence/legibility proxy chain `FALSE-PASSED` this row because lettering
is the highest-detail thing a frame can contain. The row records that explicitly (`std_oracle_would_have_said`)
and does not compute the number at all.

**My own prior bug is part of this finding.** My earlier B2 row reported the board "63.55 m away" with a size of
0.72 × 0.26 m. That was `merged:gate_banner`, found because the scan filtered by *name* and because
`getWorldPosition()` on a merged mesh returns **(0, 0, 0)**. The fix is to transform the geometry bounding box by
`matrixWorld`, which is what `measureObject` does now. A geometry claim measured off the wrong object is worse
than no measurement, because it sounds like one.

---

## 8. B39 — the before-state, deliberately captured, and it did not reproduce

B39 (enemy nameplates painting over open windows) is a **known P2 owned by someone else**: captured on purpose,
not filed as new, not suppressed. Two corrections to my own earlier row, both of them mine:

1. The dialogue case used to UNMEASURE itself — it called `gm.interactNpc('willem')` while the camera was ~70 m
   from Willem, so no dialogue opened and there was nothing to overlap. It now walks to the NPC first
   (`open_call: {npc: {id: willem, x: 2.5, z: 25}, interact_returned: true}`).
2. My earlier belief that `#nameplates` was missing at runtime was **wrong**: `index.html:18` creates it and it is
   present with 52 children. The earlier row had a scoping bug, not a game finding.

What the DOM says at the gate SHA, for both the quest log (KeyL) and an open dialogue:

* `#ui-root` child order is `#floaters, #markers, #nameplates, #hud, #quest-log, #dialogue, #tooltip, #bigmap, …`
* `z-index` is `auto` on `#nameplates` **and** on both panels → later siblings paint above earlier ones
* at the actual overlap point (`elementFromPoint` at the intersection centre, plate text `3Kobold Worker`):
  **`qd-text inside #quest-log`** and **`dlg-head inside #dialogue`** — **the window wins**

So at the points this row can reach, the reported symptom is **not reproduced**, and DOM order explains why the
panels should win. Either the symptom lives in a case I did not construct (a tooltip over a plate, a plate forced
over a panel by an explicit z-ladder elsewhere), or it has already moved. Either way it stays open with this
evidence attached rather than being closed by my convenience.

---

## 9. Defects this round found in QA's own harness

A round that only ever finds game bugs is not auditing itself. Eight of these nine produced a **wrong verdict
before I caught them**, which is the only reason they are worth listing:

1. **FLEET-7 (mixed-SHA fan-out).** A wave uploaded one tarball to every sandbox, so a "merged SHA" row could
   silently carry another lane's build. Fixed: unique names per row, `git archive` only when `src` is the toplevel,
   `tarball_sha256` stamped on every row, and in-sandbox `bundleProvenance()` comparing the served bundle to the
   tree's own `dist`. Any historical mixed-src row is treated as unverified until re-run.
2. **The aggregator loaded zero telemetry.** `fleet.py` rows carry `artifacts` (a list of absolute file paths) and
   have **no `out` key**; `aggregate_r2.py` looked for `out`, so `read_json` returned `None` for every row and the
   headline artifact printed confident blanks (`fps=None`) while the gm-sweep line vanished — with exit code 0.
   Now: telemetry is resolved from `artifacts`, with the fleet's inline `boot_json` as fallback, and a missing
   telemetry file is a **printed finding**.
3. **`page.evaluate` closure bug.** A host-side `const MARGIN` referenced inside `page.evaluate` is `undefined` in
   the page (the function is serialised), so every projection came back null and B38 reported "NO IN-BOUNDS POSE
   EXISTS" — a harness defect wearing a game-defect costume. Values are passed as arguments now, and a failed
   projection is classified as harness instead of as a finding about the corpse.
4. **Merged-mesh world position** — §7. `(0, 0, 0)` is not where the welcome board is.
5. **Three invalid camera poses, each caught by looking at the still instead of at the number.**
   B8 "every band green-dominant, B8 OPEN" was measured on a frame containing **no water at all** (the river was
   behind the player — visible on the minimap); B39's dialogue never opened; and my `subject_in_frame` test demanded
   the subject's *centre* be visible, which rejected a frame with the river plainly in it (a river running past you
   has 4 of 8 bbox corners behind the eye). B8's pose is now **derived from the `riverWater` mesh in the scene
   graph**, and the colour is sampled **inside the water's own projected rectangle**, so the number belongs to the
   water: **b−g = −0.032, B8 still open**. The row also keeps the *first* (invalid) pose as an explicit labelled
   control, and that control is correctly rejected. Every still now records `pose_at_xz`, `pose_aim_xz` and
   `pose_source`, because "name your pose" is unfalsifiable unless the coordinates are in the artifact.
6. **A core-loop targeting regression I introduced mid-round.** To stop chasing a fleeing mob I blacklisted every
   attempted mob id — but **mobs respawn**, so with ~10 kobolds near the spawn the loop starved itself:
   **42 attempts, 0 kills**, which the row correctly self-reported as `harness: no mob died at all`. Correct
   behaviour by the row, wrong behaviour by me. Now a budget of two attempts per id, respawn-eligible, with the
   flee-state preference kept.
7. **`montage`'s default font does not exist in this image** (`helvetica`), so the contact sheet built *unlabelled*
   while still exiting non-zero — the failure mode where the artifact exists and is quietly wrong. Now it points
   at a real `.ttf` and fails loudly otherwise.
8. **A SHA typo in my own wave matrix** (`a391119` instead of `a391123`) caught by printing the matrix's SHAs
   *before* launching, which is now a step rather than an intention.
9. **Procedural:** `pkill -f "scenarios/b2_lettering…"` matched its own command line and killed the shell running
   it, taking two validation runs with it. Kills are now by PID.

---

## 10. What this round refuses to claim

* **Prior harvested waves** (`playtests/round2/fleet/r2-*`, `r2b-*`) are **not gate evidence**. Their `results.json`
  lists 2 rows, carries no `verdict`/`build_sha` fields, and the driver version that produced them is not
  attributable. Some of their bytes are verifiably the `a391123` build (`index-BYv0Ovga.js`), so they appear in
  this report **only** as labelled cross-checks, never as rows.
* **On-host fps** measured on this VM while the fleet ran (4.8 fps minimal tier, 43.6 % frames >250 ms) is
  **harness-only** and is not in §2. It agrees with Daytona, which is reassuring, not load-bearing.
* **The +58 frame-time draw** from an earlier round is not reproduced here and is not claimed either way. Only the
  tier-to-tier bound is quoted, because that is what the data supports.
* **No B30/B31/B32 verdict.** The Director has recorded those three as UNMEASURED for this round, correctly:
  they were a gap in the catalog hand-off, not a gap in the run, and silence in a results table is how the next
  B29 gets born. My stills and probe numbers are attached for whoever picks them up.
* **B33's PASS is a detector PASS.** `dot_pattern.py` self-tests against a lattice I plant at a known period
  (planted 34 px, recovered 66.2 px, strength 2689 against 284 of noise-only floor) and then reports *no
  significant ground lattice* on all three suspect floors. A detector that cannot find a planted thing cannot
  certify its absence.
* **B8's number is probe-scale** — measured inside a projected rectangle, not a presentation-scale screenshot
  claim, and the sentence says so next to the number.

---

## 11. Recommendations, in the order they unblock a ship

1. **Decide the perf basis explicitly.** Either (a) add a **GPU-basis** row to the gate (a Daytona GPU sandbox, or
   an on-host GPU measurement promoted to gate status by the Director, not by a QA lane), or (b) keep the CPU basis
   and accept that shipping requires `renderScale ≈ 0.36`, below the current 0.55 floor. Both are criterion
   changes; both are honest if made in the open. Silence plus a shipped demo is the one option that is not.
2. **Pacing is separable from fps.** 23.8–27.1 % of frames over 250 ms at 0.28 Mpx — where the p50 is already
   200 ms — says the frame time is *spiky*, not uniformly slow. A frame-cost spike hunt (shader recompiles,
   texture uploads, GC) is cheap and would show up in the same instrument.
3. **B38: look at the click-queue drain**, not at the aim point. The evidence says the click arrives, the pick
   resolves to the corpse, and `openLoot` is not called — most often on the first click on a fresh corpse.
4. **B8 is open and now measurable in one number** (b−g inside the water's projected rect). That is a material
   fix with a built-in regression test.
5. **Keep the pose rule.** Four verdicts were argued over one unreachable frame on this project. Every visual row
   here now names its pose, its reachability, and whether its subject is provably in the frame.

---

## 12. The two rows the Director asked for mid-round

### 12a. Every mine/combat still must be shot alive (HARNESS-15)

He found that Round-2 stills in `playtests/harness_b2/` were **`#death-overlay` screens** — the avatar had
been killed by Kobold Vermin, Release Spirit was never pressed, and `Hud.ts:191-196` dims the world *on
purpose* — which another lane had measured as "the mine is near-black, mean 6 %". Real arithmetic on an
invalid frame.

My visual rows had **no state precondition at all**, so they could not have proved otherwise. They now do:
before every pose the row calls `ensureAlive()` (reads `#death-overlay` computed visibility **and**
`combat.playerDead` **and** `player.hp`; if dead it calls the shipped `Combat.release()`), and every still
carries `state_precondition` + `game_state`. The four poses the Director asked for, shot alive on the gate
build locally (local is admissible for pixel/geometry checks — no fps claim is made from them):

| ID | Verdict | Measurement |
|---|---|---|
| **B3** mine-entrance readability | **PASS** | frame mean luminance **0.184** (a death screen reads ≈0.06 — the number he reproduced was 0.072), entrance crop σ **0.0538**; criterion printed in the row: overlay hidden AND mean > 0.12 AND σ > 0.05 |
| **B30** raw-terrain checkerboard | **PASS** | `dot_pattern.py` run in-row against the still: *no significant ground lattice* (the detector self-tests against a planted lattice first, so an absence claim means something) |
| **B31** black void cube | **PASS** | **0** black-material meshes visible in the scene graph, and **0.93 %** of the frame at or below 2 % grey |
| **B32** floating indoor quest marker | **NOT-A-DEFECT as reported** (pointer, not beacon) | see below |
| all poses | overlay hidden, `was_dead: false` | 8/8 poses carry the proof |

**B32 was nearly a FAIL manufactured by my own instrument, twice.** The first version queried
`#quest-marker`/`.quest-marker`, which do not exist (markers are children of `#markers`), so it reported
"no marker element" as a fact about the game — the same class of mistake as my `#nameplates` one. The
rewrite found **one marker on screen (23×46 at 652,124, label `"?"`) while the player stands in the mine
chamber with a quest active**, then tried to decide "pointer at an outdoor objective" versus "beacon
floating in this room" by projecting the objective to screen — and the projection threw, because I wrote
`window.__WOW_DEBUG__.game` and **`__WOW_DEBUG__.game` does not exist at this SHA**
(`tools/qa/probe_keys.cjs` lists the debug surface; `window.__game` is the live handle). The row then
correctly refused the verdict and printed `INCONCLUSIVE`.

Even fixed, that test could not have decided anything: **the objective is 145 m away and behind the camera
in that pose**, and a point behind the eye projects to mirrored nonsense. So the row now performs the test
that *can* decide it — **turn the camera to face the objective and see whether the marker moves onto it.**
A pointer tracks; a beacon in the room does not:

```
objective projection after turning:  screen (631, 148), in_front: true
marker after turning:                centre (626, 86),  label "?"
nearest marker to objective:         62 px        → tracks_objective: true
```

**Verdict: NOT-A-DEFECT as reported.** The marker is the objective pointer aimed at Willem 145 m outside,
drawn 62 px above his projected position (the offset is where a pointer puts its glyph, not a bug).
**Residual, for the owner rather than for the ledger:** the marker is labelled `"?"` rather than the
objective's name, and it stays on screen while the player is indoors — if the design intent is "no marker
once the objective is unreachable from this room", that is a design decision, and this row's evidence says
the marker is *behaving*, not *malfunctioning*. B32 can be closed as reported, or re-scoped to the label.

### 12b. Does a fresh Level 2 survive `kobold_camp_cleanup`?

Row: `tools/daytona/scenarios/l2_survivability.cjs` (local, as he specified — no wave needed). Level earned
with real kills, `grantXp`/`addXp` absent, the kit pressed by resolved code, and the driver's retreat policy
printed beside the result.

**Answer so far: not scorable at this frame rate, and the reason is the driver, not the camp.**

* Level 1 across the whole row (`level_at_start: 1 → level_at_end: 1`), so the camp phase never started
  (`requiresLevel: 2` blocked the accept, and the counter snapshot came back empty for exactly that reason).
* **0 deaths in 20 engagements; 224 total damage taken (~11 per engagement)** at level 1 with the shipped kit.
* **17 of 20 engagements ended as "the driver lost the target"** — at ~4 fps a Kobold Vermin walks out of
  range between two polls. Two earlier drafts collapsed that into a field called `harness_retreats: 19`,
  which read as *"the camp forced 19 retreats"* when 16 of them happened at **full health**. The field is
  now split three ways — died / disengaged-at-low-hp / lost-the-target — because that collapse was a
  misleading number wearing a harness label.
* Direction of bias, stated: the current chase **pins the player next to the target each iteration**, which
  stops the mob kiting for free damage. **Any death count from this row is therefore a lower bound** and it
  must never be quoted as "the camp is easy". The alternative — 0 fights — answers nothing.

What it does support, and it is exactly the question he asked: the death that started this row came from a
driver with **no** retreat policy, and a driver that bandages at ≤40 % and disengages at ≤15 % took ~11
damage per engagement and **never died**. That is consistent with *"the earlier death was a harness that
never retreated"*, and I record it as **consistent-with, not proven**, because my driver never reached
level 2 to fight the actual camp.

### 12c. The keymap seam, and why I did not simply adopt it

He put `gm.keys()` on `main` at `8b1095f` and asked drivers to resolve codes instead of hard-coding them.
**It is not in my gate bundle.** `tools/qa/probe_keys.cjs` against the served gate build returns
`gm_keys_is_fn: false`, `keys_call: "not present at this SHA"`, and `gm` exposing only
`accept, turnIn, interactNpc, setHp, damagePlayer, addBag, killAll, aggroAll` — plus no reachable abilities
array anywhere on the live objects. Adopting `gm.keys()` unconditionally at `a391123` would break the rows
I am using it to stabilise.

So the row implements the **pattern**, honestly: it resolves through `gm.keys()` when the served bundle has
it; when it does not, it records `kit_resolution.source: "fallback literals — gm.keys() absent in this
bundle (gate SHA predates 8b1095f)"`, prints the `gm` surface it found, reads the hotbar back from the DOM,
and `ok` is gated on `!keyDrift`. **A stale code must surface as UNMEASURABLE (keymap drift), never as a
game result** — which is his rule, applied at a SHA where the seam cannot apply it for me.

Two related probe findings worth whoever owns the debug surface: `__WOW_DEBUG__.ready` is also absent at
this SHA, so every scenario's boot wait falls through to its timeout (benign, but it is why boots are slow);
and `__WOW_DEBUG__.game` is absent while `window.__game` exists — an inconsistency that cost me a verdict
above.

---

## 13. A finding about the QA driver, not the game

Three chase variants of the same kill loop, same build, same sandbox:

| variant | attempts | kills | note |
|---|---|---|---|
| v1 — nearest living mob, up to 4 attempts per id, leash 4 closes | 16 | **3** | TTK 6.02 sim-s, 35 XP per kill (this is the only measurement of a real kill this round) |
| v2 — permanent blacklist of attempted ids | 42 | **0** | starved itself: mobs respawn |
| v3 — flee-preference + 2 attempts per id | 83 + 83 | **0** | ~51 lost-target endings across two sandboxes |

I built v2 and v3 to fix a perceived problem in v1 and each made the measurement worse. `core_loop` is now
reverted to v1 and stamps `driver_variant` plus this comparison into its own artifact, **because a kill count
or a TTK quoted without the chase variant is not reproducible**. Nothing in §5's arithmetic comes from v2 or
v3, and no number in this report treats a 0-kill run as evidence about game pacing.

---

## 14. Two things I caught by looking at my own artifacts

### 14a. The "bag HUD" still was the demo end card

`playtests/round2/fleet/r2x2a/b35_bag/b35_bag_hud.jpg` is captioned in the sheet as the bag HUD after a
reward into a full bag. It is not. Opened at full size it is **the demo's end card** — *"NORTHSHIRE VALLEY —
Elwynn Forest — Thank you for playing the demo, Citizen"* with **Level reached 5, Enemies slain 0, Quests
completed 4 of 12**, and the reward row (Pikeman Shield, Pikeman Trousers, Goldshire Heavy Jacket, Deputy's
Chainmail, Innkeeper's Longstockings) over a `Continue adventuring` button, with the reward chatter still
visible behind it in the chat log (`You receive loot: Pikeman Shield`, `Northshire Barrel`, `230 experience`).

What that does and does not invalidate:

* **The B35 measurements stand.** The row's claims are state and DOM facts — bag 6 → 8 entries with the
  reward surviving a full bag, the grant-exemption demonstrated, and `hud_slot_count_equals_bag_capacity_6`
  read from the slot elements, which are visible in that very frame at bottom-right. A `phase: "play"` field
  in the telemetry also said the game was in play when the screenshot was taken, so the row's *own* state
  claim disagreed with its own pixels and nobody noticed, because nobody looked at the pixels.
* **The caption was wrong, and the artifact was allowed to imply something it does not show.** Fixed in the
  sheet: the tile now says what it is. The row's PASS verdict rests on the state reads, which the report says
  explicitly rather than leaving a reader to infer it from a misleading thumbnail.
* **And the frame is useful evidence for someone else's question.** The end card's own arithmetic — **level 5
  with zero enemies slain and 4 of 12 quests** — is what a `gm.turnIn`-driven row produces. That is a harness
  path, not a play path, and it is exactly the shape of evidence the pacing lane should not mistake for
  progression pacing. It is recorded here so nobody quotes it as "the demo reaches level 5 in four quests".

The lesson is the same one as B2 and B8, arriving from the other direction: **the still has to be opened.**
A row can pass every state assertion it makes and still ship a picture captioned as something it is not.

### 14b. Artifact namespacing

The Director's pre-flight found this branch overlapping `main` on 16 `playtests/` paths —
`playtests/director_b2fix/*` and `playtests/round1/*`, which are **his** artifacts, arrived here through
earlier lane history. All of them are moved under `playtests/qa_fleet_interim/inherited_*` so a merge sees
one prefix from this lane and no add/add binary conflicts; nothing was deleted, and
`playtests/qa_fleet_interim/README.md` says whose bytes are whose. This lane's own Round-2 evidence lives in
`playtests/round2/`.

---

## Appendix A — artifact map

```
playtests/round2/
  contact_sheet.jpg                  the linked sheet; every tile labelled scenario | pose/case | bundle
  analysis/headline_numbers.json     roll-up: verdicts, P0 coverage, per-tier fps table, fill-rate attribution
  analysis/contact_sheet_manifest.json
  fleet/r2x1 r2x2a r2x2b r2x2c r2y1 r2z1   per-row telemetry.json + stills, one directory per sandbox row
docs/QA_ROUND2.md                    this file
tools/daytona/matrix/r2_wave_*.json  the exact waves: names, src, sha, out, budget, scenario_timeout, env
tools/qa/{aggregate_r2,contact_sheet_r2,reconcile_sandboxes,dot_pattern,probe_scene}.py|.cjs
```

## Appendix B — teardown reconciliation

Every wave's `results.json` was reconciled with an independent listing of live sandboxes (`created` vs `alive`,
organization-wide total alongside ours). All waves: **0 of our sandboxes alive after teardown**. One wave's
reconciliation reported `org total alive: 3` — sandboxes belonging to sibling lanes, which this lane neither owns
nor touches. `npx vite preview` processes on this host were terminated only by the PID each run started, after
`run_playtest.py` was fixed to stop orphaning the node grandchild that holds the port.
