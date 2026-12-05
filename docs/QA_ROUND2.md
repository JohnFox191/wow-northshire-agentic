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
| B30/B31/B32 | `regression_stills`, shot **alive**, ×3 runs | B30 **PASS**, B31 **PASS**, B32 **NOT-A-DEFECT** (pointer, not beacon) | on-host (gate build) | §12a: no ground lattice; 0 black-material meshes + 0.9 % frame near-black; and the marker tracks the projected objective to ~10 px across a ±18/36° yaw sweep (on screen 4/4). Run 2's FAIL was the glyph leaving the viewport — kept on record |
| **B3** | `regression_stills`, alive | **PASS** | on-host | frame mean 0.184 (a death screen reads ≈0.06), entrance σ 0.0538 |
| L2 survivability | `l2_survivability` | UNMEASURABLE (driver could not hold targets) | on-host | 0 deaths in 20 engagements, 224 damage taken total; 17/20 lost-target; camp phase never reached (§12b) |
| B34 | `regression_stills` + `probe_pitch` | **NOT-OBSERVABLE-BY-SEAM** (corrected from NOT-OBSERVABLE-IN-GAME) | on-host (gate build) | §16: no seam call can move pitch (resting −14.09°); the Director's RMB drag reaches 4.42°-46.11°, so sky art is reachable in play. Filed as `HOOK-CAMPITCH`, not a camera defect |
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

A round that only ever finds game bugs is not auditing itself. Twenty entries now; most of them produced a
**wrong verdict or a wrong number before I caught them**, which is the only reason they are worth listing:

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
10. **The kill-by-PID rule bit me in a new way:** one of my cleanup loops (`pgrep -f "vite…preview --port 4173"`)
    matched *itself* and returned exit 143, and a later targeted kill took down the preview server **that my own
    stills and survivability rows were still driving against**. Restarting on port 4188 from the frozen gate tree
    with a `served == own-dist` check recovered it, but it cost wall clock I had budgeted for samples — one of
    which (`l2_surv5`) never landed (§15c). Recording it because "I cleaned up my processes" is not automatically
    a good outcome when the cleanup was aimed by eye.
11. **`hotbar_readback: []` while the hotbar is plainly on screen.** My selector used `.hotbar-slot` /
    `.ability-slot`, which do not exist; the real classes are `.slot`, `.slot-key`, `.slot-cost`, `.slot-cd`,
    `.slot-charges`, `.bag-slots` (`tools/qa/probe_hud_dom.cjs`). An empty readback reads as "the build renders
    no hotbar" and would have been quoted as a HUD defect.
12. **A probe that reported "0 floating, 0 grounded" having measured nothing:** the bounds accumulator was
    initialised without the keys it reads, so `acc.minY === null` was false for an absent key, `Math.min(undefined, y)`
    was `NaN`, and `NaN` fails both the floating *and* the grounded test. Both branches returning zero is the tell,
    and it is now the first thing checked in that file (§15a).
13. **"Widest flat mesh = terrain" is wrong in this scene:** the widest such mesh is `props_0`, merged props at
    271 × 134 × 23 m, so the second floating-prop probe computed gaps against props. Scene-root groups are unnamed
    at this SHA, so there is no honest selector for the ground; the question goes unfiled rather than guessed (§15a).
14. **`montage -label` renders one line and lets it run across the neighbouring tile** — the built sheet's fifth
    row was unreadable overprint. Captions are now wrapped to the tile's pixel width and truncated with an
    ellipsis. Same commit fixes local tiles printing `bundle ?`: fleet rows store `served_bundle` (list), local
    rows `served_bundle_name` (string), and the builder read only the former.
15. **My survivability row read `state().combat.healingCharges`; the seam calls it `combat.charges`**
    (`Runtime.ts:558`). The bandage tier could therefore never fire, and `bandages_used: 0` across 81
    engagements is a statement about my selector, not about the kit — which silently turned "survived using
    the shipped healing" into "survived with two bandages the driver could not see" (§12b). Same family as the
    `#quest-marker`, `.hotbar-slot` and `__WOW_DEBUG__.game` mistakes: **query the seam's real surface before
    treating an absent field as a fact about the game.** A field-name census of `state()` belongs in the QA
    docs for exactly this reason.
16. **A single-frame pixel-distance oracle for a distant subject is a coin flip.** B32's "is the marker
    within 70 px of the projected objective" test returned **tracks at 62 px** on one run and **FAIL at
    208 px** on the next — same pose, same build — because at a 145 m objective the glyph lands near the
    horizon and can leave the viewport (`y = −58`). Replaced with a **yaw-sweep motion test** (does the
    marker move *with* the objective across ±18/36°, refusing when it is off-screen), which agrees to
    ~10 px over 500 px of sweep and is range-tolerant. Recorded so nobody reinstates the pixel version.
17. **Pixel metrics from one still are not reproducible to the decimals I published.** Three identical
    re-shoots: B8 water b−g **−0.0318 / −0.0866 / −0.0901** (sign stable, magnitude 2.8× spread), B3 frame
    mean 0.184 / 0.214 / 0.214. The camera framing is identical (14.09°), so the cause is the **quality
    governor settling at a different tier each run** — the change is texture/dressing detail, visible in
    the game's own chat line `Auto-quality: reduced (render 85%, far 260, dressing reduced)`. Verdicts
    keyed to named thresholds survive; four-decimal quotes do not, and §12a now publishes the spread
    instead of a single run's digits.
18. **The camera-seam trap worth knowing before writing any pose row:** `teleport(…, { seat: true })` and
    `__WOW_DEBUG__.frame(id)` both write `camPitch = 0.32 / camDist = 8.2` and **nothing in the seam
    reverses it** — every later teleport, `face` or not, keeps the seated framing (§17). `frame`'s
    docstring advertises orbiting and mentions the re-seat only in passing. My rows are provably clean
    (`camPitch_written = 0.20` at 7/7 measurable poses), and the stills row now carries per-pose
    `camera_framing` with a `seated` flag so a future edit cannot reframe silently. Assert
    `camPitch_written`, not the angle: terrain and wall collision move the measured elevation by ~1°
    legitimately, while a seat is a 6.6° step.
19. **My B38 row's `in_bounds_attempts` is not a count of valid tests.** Each of the seven artifacts fires up
    to three clicks (varying `torso_dy`) at the **same corpse**; once a click opens and loots it, every
    later click in that row is a re-click on a looted corpse — not a test of "a click on a corpse opens the
    window". The gate dict has no bucket for that, so 6 of my 15 recorded attempts silently rode along in
    the denominator. Any rate divided by `in_bounds_attempts` is therefore an undercount of the drop rate
    (§18 re-derives it on valid tests: 4 drops / 9 valid = 44 %, not 26.7 %).
20. **A per-attempt `failing_link` string survives into successful attempts.** On rows where the gate counted
    `game_side_failures: 0`, individual attempts still carry `"openLoot ran and the window stayed as-is —
    inspect class trace"` in `failing_link`, and the sole attempt of the 1/1-success local run carries one
    too. So the per-attempt string cannot be used as a classifier and the row counters are the only
    authority — which is exactly the field that item 19 shows is mis-bucketed. Together the two make the
    B38 rate a *floor-with-caveat*, not a percentage.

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
* **No B30/B31/B32 verdict.** The Director had recorded those three as UNMEASURED for this round, correctly at the time; §12a now carries measured verdicts for all three after the alive-state re-shoots:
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

**B32 took three runs and one reversal, and the reversal was my oracle, not the game.**

Run 1 (`stills_v9`) used a single-frame test — turn to face the objective, is the marker within 70 px of
its projected position? — and passed at 62 px. Run 2 (`stills_v10`, re-shot after the seat investigation)
**returned FAIL at 208 px**: same pose, same build, same objective (Willem, 145.3 m), and the marker glyph
sat at **y = −58, off the top of the viewport**. Two runs, opposite verdicts. At 145 m the glyph lands near
the horizon, so a few degrees of final yaw decide the pixel distance and a fixed 70 px threshold is a coin
flip. That is not an oracle, and the fix was not to pick the run I liked.

Run 3 (`stills_v11`) asks a range-tolerant question instead: **sweep the yaw and see whether the marker
moves with the objective.** A pointer tracks; a beacon welded into the room does not.

| yaw offset | objective x | marker x | marker y | on screen |
|---|---|---|---|---|
| 0° | 629 | 621 | 71 | yes |
| +18° | 864 | 865 | 112 | yes |
| −18° | 415 | 423 | 112 | yes |
| +36° | 1138 | 1140 | 106 | yes |

Across every usable pair the marker's displacement matches the objective's to within ~10 px over sweeps of
235, −214 and 509 px, and it stayed on screen at 4/4 samples with a consistent vertical offset (the glyph is
drawn above the target's head). **Verdict: NOT-A-DEFECT — it is the objective pointer aimed at an outdoor
target 145 m away, not a beacon floating in the mine chamber.** The FAIL run stays in the artifacts and in
the row's `discriminator_history` field rather than being deleted, because *2 valid runs agree and the
disagreement was the instrument* is the kind of statement worth being able to audit.

**Residual, for the owner rather than the ledger:** the marker is labelled `"?"` rather than the objective's
name, and it stays on screen while the player is indoors — if the intent is "no marker once the objective is
unreachable from this room", that is a design decision, and this row's evidence says the marker is
*behaving*, not *malfunctioning*.

**And re-shooting exposed a precision problem in my own numbers.** Three runs of the identical poses:

| metric | run 1 | run 2 | run 3 | what is claimable |
|---|---|---|---|---|
| B8 water b − g | −0.0318 | −0.0866 | −0.0901 | **sign**, negative 3/3 — not the third decimal (spread 2.8×) |
| B3 frame mean | 0.1844 | 0.2139 | 0.2135 | the PASS (criterion > 0.12), with ~16 % run-to-run spread |
| B3 entrance σ | 0.0512 | 0.0721 | 0.0717 | the PASS (> 0.05), same spread |
| B31 near-black fraction | 0.0089 | 0.0090 | 0.0086 | 0.9 %, stable |

The camera elevation is identical across runs (14.09°), so the drift is not pose — it is the **quality
governor settling at a different tier per run** (chat even says so: `Auto-quality: reduced (render 85%, far
260, dressing reduced)`), which changes texture and dressing detail and therefore pixel statistics. Any
single-still metric quoted to four decimals at this build is over-claiming; sign plus a named threshold is
what survives. That applies to numbers I published earlier today, and they are corrected above rather than
quietly re-quoted.

### 12b. Does a fresh Level 2 survive `kobold_camp_cleanup`?

Row: `tools/daytona/scenarios/l2_survivability.cjs` (local, as he specified — no wave needed). Level earned
with real kills, `grantXp`/`addXp` absent, the kit pressed by resolved code, and the driver's retreat policy
printed beside the result.

**Answer: not scorable at this frame rate — and the reason is the driver, not the camp.** Four complete
runs, **81 engagements, 0 deaths**, and **the camp itself was never reached**:

| run | engagements | auto-attack **off** at engagement start | HP low-water | deaths | damage taken (total / worst single fight) | kills | ended at |
|---|---|---|---|---|---|---|---|
| `l2_surv` | 21 | 11 | **12** | 0 | 180 / 52 | 2 | 12 hp, L1 |
| `l2_surv2` | 20 | 9 | 38 | 0 | 224 / 54 | 3 | 40 hp, L1 |
| `l2_surv3` | 20 | 8 | **8** | 0 | 152 / 54 | 1 | 8 hp, L1 |
| `l2_surv4` | 20 | 10 | 92 | 0 | 287 / 53 | 1 | 100 hp, L1 |
| **total** | **81** | **38 (47 %)** | **8** | **0** | — | — | **never L2** |

* Level 1 across all four rows (`level_at_start: 1 → level_at_end: 1`), so the camp phase never started —
  `requiresLevel: 2` blocked the accept, which is why the quest-counter snapshot came back empty.
* **Time-to-kill, from the artifacts that landed real kills** (`core_loop`, 7 kills): **6.0 / 6.02 / 6.2 /
  6.4 / 8.1 / 8.1 / 8.13 `sim` seconds**, median **6.4 s**, per Kobold Vermin with the shipped kit. XP is
  **35 per kill** (one showed 40), the quest `a_threat_within` gives **40**, and **400 XP** leaves level 1 —
  so the no-`grantXp` path to the camp is **11-12 kills**, about 70-95 `sim` seconds of pure fighting
  before the first objective is even offered.
* The survivability runs themselves **cannot yield a TTK**: the loop's exit reason conflated "mob dead" with
  "loop exited", so only `core_loop`'s kill records are clean. Stating that instead of quoting a median
  from a conflated field.
* **17 of 20 engagements in one draft ended as "the driver lost the target"** — at ~4 fps a Kobold Vermin
  walks out of range between two polls. An earlier version collapsed that into `harness_retreats: 19`, which
  read as *"the camp forced 19 retreats"* when 16 happened at **full health**; the field is now died /
  disengaged-at-low-hp / lost-the-target (§9).
* Direction of bias, stated: the final chase **pins the player next to the target each iteration**, so the
  mob cannot kite for free damage — **any death count here is a lower bound** and must never be quoted as
  "the camp is easy". The alternative, 0 fights, answers nothing.

**And a correction that changes how the survival numbers read: my driver never used a bandage, because it
could not see the charges.** The retreat policy bandaged when `state().combat.healingCharges > 0`, but the
seam exposes that value as **`combat.charges`** (`Runtime.ts:558`, `charges: c?.healingCharges ?? 0`). The
guard was therefore always false and `bandages_used` was 0 in all 81 engagements for a harness reason. So
these are survival figures **without the healing kit** — the avatar reached **8 HP** with two unused bandages
on the bar — which makes "0 deaths" a statement about a *handicapped* player, not a well-played one.

What this supports, and it is close to the question he asked: the death that started this row came from a
driver with **no** retreat policy, and a driver that disengages at ≤15 % hp — with auto-attack off half the
time and no bandages — took ~11-14 damage per engagement, bottomed at 8 HP, and **never died in 81
engagements**. That is consistent with *"the earlier death was a harness that never retreated"*, and I record
it as **consistent-with, not proven**, because no run of mine reached level 2 to fight the actual camp.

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

**And the hotbar assertion has a correct selector now.** My fallback printed `hotbar_readback: []`, which
reads like "the build renders no hotbar" — it does not: open any still and the hotbar is plainly there. The
real classes (`tools/qa/probe_hud_dom.cjs` against the gate build) are **`.slot` ×12, `.slot-key` ×6 (the
`1`…`6` labels), `.slot-cost`, `.slot-cd`, `.slot-charges`, `.bag-slots`** — my query used `.hotbar-slot`
and `.ability-slot`, which do not exist. So a keymap-vs-HUD assertion is possible at this SHA after all:
read `.slot-key` next to the ability it labels. That probe also re-confirms the overlay inventory used in
the B39 row (`#floaters` 40 children, `#markers` 12, `#nameplates` 52, `#hud` 9, all under `#ui-root`) and
that `combat.autoAttack` is **true at boot**, which is what makes it turning off later worth a look.

---

### 12d. Why the camp was never reached: an auto-attack that is not sticky (measured)

The survivability row's real finding is a mechanism, and it explains the death-screen stills better than
"the camp is too hard" does. In the pinned-chase run (`l2_surv4`, 20 engagements, 0 deaths, level stuck at
1), the driver read `combat.autoAttack` **before every engagement without writing it** — and it was:

```
autoAttack true at engagement start : 10 of 20
autoAttack false at engagement start: 10 of 20        ← the flag alternates, fight by fight
total damage dealt over 607 s wall  : 321   (≈16 per engagement)
total kills                         : 1     → 35 XP → level stuck at 1 (400 needed)
final rage                          : 0

across all four survivability runs  : auto-attack false at engagement start in 38 of 81 (47 %)
```

Chain of consequence, all of it measured in the same artifact: **auto-attack off → no rage generated →
Heroic Strike (10 rage) cannot fire → ~16 damage per engagement → the Kobold Vermin never dies → no XP →
level 2 never happens → `kobold_camp_cleanup` is never offered.** The camp's difficulty is not what stopped
this run; the driver's ability to swing was.

Two things follow, and they belong to different owners:

1. **Harness (mine, fixed):** the row read the flag and *asserted* it in prose instead of acting on it.
   It now presses the **resolved** `auto_attack` code when and only when the read says off, re-reads
   rather than assumes, and stamps `auto_attack_turned_on_by_harness` per engagement. A run whose fights
   dealt no damage now says so in its own verdict line instead of reporting "0 deaths".
2. **Game (for the combat owner, not mine to fix):** in that run **nothing between engagements pressed
   `Digit6`** — no keypress, no release (0 deaths), no manual de-target (0 low-hp disengagements) — and yet
   the flag was off at half the engagement starts, alternating. Candidate: auto-attack is not sticky when
   the target changes or the target leaves range, i.e. a player chasing a kobold that sidesteps would
   quietly stop swinging. I cannot claim that from a loop that teleports and re-targets every iteration, so
   it is filed as a **measured observation with a named confound**, not a defect. If it is real it is a
   serious one for feel, and the cheapest confirmation is to walk into range normally and watch the flag.

And the honest inversion of the Director's hypothesis: his was *"a driver with no retreat policy died, and
the overlay is the harness's fault"*. My data supports *"a driver that cannot damage the mob stands there
taking hits until it dies"* — which is a stronger and simpler story, and it makes the retreat policy beside
the point. I record his as unproven and mine as **the shape my own artifact shows**, and neither as settled:
my driver never got to fight the camp at level 2.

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

### 14b. Artifact namespacing — and why my first fix was the wrong one

The Director's pre-flight found this branch overlapping `main` on 16 `playtests/` paths —
`playtests/director_b2fix/*` and `playtests/round1/*`, which are **his** artifacts, arrived here through
earlier lane history. My first fix moved them under `playtests/qa_fleet_interim/inherited_*`.

That was wrong, and checking rather than assuming caught it: compared against `origin/main`, **all 33 of
those files are byte-identical to main's copies and none is unique to this branch**. Moving them created
~17 MB of duplicate binaries in the tree and changed nothing about the merge. They are now **deleted**
from this branch, and main's copies at the original paths are canonical.

His number and mine both needed checking too. He reported 16 overlaps; my branch changes 482 paths under
`playtests/`. Neither is the merge-relevant quantity. The quantity that decides whether a merge is a
guessing game is **how many changed paths exist on both sides with different bytes**, and that is
**0** — which `playtests/qa_fleet_interim/README.md` records along with the method, so the next lane can
re-run it instead of trusting anybody's count. This lane's own Round-2 evidence lives in
`playtests/round2/`.

---

## 15. Things I looked at, and what I refused to claim

### 15a. The B34 tile appears to show floating props — and I could not measure it

Opened at full resolution, the `still_b34_sky.jpg` frame (a probe pose aimed upward from the abbey road)
shows two tower-like props with a clear gap of grass underneath them and a pale slab sitting above the
hillside. That looks like a placement defect. Filing it from a picture is exactly what this round is
supposed to stop, so I tried twice to measure it and **failed twice**:

* **Instrument 1** ranked every named group by `minY` above the **world origin** and produced a confident
  "25 floating objects". That number is worthless: Elwynn's hills climb above 20 m, so a building on a
  slope is legitimately 9 m above the origin. (That run also first printed **"0 floating, 0 grounded"**,
  because the accumulator was initialised without the bound keys — `acc.minY === null` is false for an
  *absent* key, so `Math.min(undefined, y)` is `NaN`, and `NaN` fails both comparisons. A reassuring zero
  from a probe that had measured nothing: §9's pattern, one more time, in a file I wrote eleven minutes
  earlier.)
* **Instrument 2** tried to be honest — gap to the **ground under the prop** — and chose "the ground mesh"
  as the widest flat-ish mesh in the scene. That mesh is **`props_0`**: merged props, 271 × 134 m and 23 m
  tall. The reference surface was itself props, so the one gap it reported (`abbey_13`, 2.08 m, with its
  nearest ground vertex 7.8 m away) is meaningless too. The scene root's groups are **unnamed** (`Group`
  with 8 / 28 / 11 / 41 / 11 children, plus `formaProps` with 19), so there is no reliable name to select
  the terrain by either.

**So: no defect is filed.** The two candidate groups are named here for the level owner — `abbey_5`
(minY 9.5 m, `#ffffff`, 32.5 × 6.4 m) and `abbey_9` (minY 8.23 m, `#e8d8b4`), plus a pale `#6f8ea8`
`props_11` at minY 34.19 m over at x ≈ −193 — any of which may be perfectly correct geometry on a hill.
What is *defensible from the artifact* is only this: the props' lowest points sit 8-34 m above the world
origin, and **nothing in this round establishes the height of the ground beneath them.** To settle it
needs the terrain object, which at this SHA is addressable only as an unnamed group — worth fixing in the
debug surface, because every placement question in the game has to go through it.

### 15b. The boot tile is not a title screen

The thumbnail looked like a menu, so I cropped it at full size: the frame is in-world — `Northshire
Volunteer`, 100/100, Warrior, level 1, HUD and trees rendered. The `boot` row's telemetry carries seven
named gates (`game_present`, `zero_console_errors`, `zero_page_errors`, `formaProps_group_with_meshes`,
`webgl2`, `rendered_real_pixels`, `bundle_provenance`) all true plus the renderer string, so its PASS is
measured, not asserted. No correction needed — but the check was worth doing, because the B35 tile one
thumbnail away was *not* what its caption said (§14a).

### 15c. The L2 survivability row's last sample never landed

The AA-corrected sample (`l2_surv5`, which presses the resolved `auto_attack` code when the read says off)
was still inside its own level-earning budget when my wall clock ran out and `timeout 430` killed it —
**no `telemetry.json`, so no artifact and no claim.** What this row therefore establishes is §12d's
mechanism from `l2_surv4` (10 of 20 engagements started with auto-attack off, 321 total damage, 1 kill,
level stuck at 1) and the fix in code, not a survivability number. **The camp's difficulty at level 2 is
UNMEASURED this round**, and the scenario is ready to run for whoever has the frame budget: it needs a
build that holds above ~10 fps, which per §0 the gate build does not have in Daytona.

---

## 16. The camera cannot look up **from the debug seam** — measured, refuted mid-publication, and corrected

> **CORRECTION, and it is the Director's, not mine.** The −14.09° figure is exact, but it is the
> **resting** elevation, not a clamp. A real right-button drag moves it: default 14.09° above the player,
> **46.11°** dragging down, **4.42°** dragging up (camera height 3.37 → 7.06 → 2.12 m; horizontal 7.25 →
> 5.30 → 7.40 m), and the code agrees — `camPitch` is clamped `[0.03, 1.15]` and adjusted **only when
> `inp.rmbHeld`**, from `d.dy` (`PlayerAvatar.ts:36/:126`); LMB is yaw-only, which is what my data actually
> showed. So the finding is a **seam gap (`HOOK-CAMPITCH`: expose pitch and `camDist` on `__WOW_DEBUG__`)**,
> not a camera defect, and B34 is **`NOT-OBSERVABLE-BY-SEAM`**, not `NOT-OBSERVABLE-IN-GAME` — sky-side art
> *is* reachable, by a player dragging up with RMB. My error class is worth naming because it generalises:
> **I inferred a constraint on the game from the reach of my own instrument.** The sweep was honest (it
> published the commanded values and two decimals, which is exactly what let him reproduce and refute it) —
> it just measured the seam's envelope and I wrote it up as the world's. Everything below is retained as the
> seam-only claim it should always have been, and the UX question he raised stands on the record: does a
> player *discover* RMB-look without a hint?

A "sky" pose came back full of ground. I could have captioned that "pitch is clamped" from the frame,
which would have been a guess dressed as a finding. Measured instead
(`tools/qa/probe_pitch.cjs`, gate build, 12 settled frames after each command):

| commanded elevation of the aim point | achieved camera pitch | achieved yaw |
|---|---|---|
| rest | **−14.09°** | −180° |
| 0° | −14.1° | 90.1° |
| +15° | −14.09° | 90° |
| +45° | −14.09° | 90° |
| +70° | −14.09° | 90° |
| 0° (different azimuth) | −14.1° | 0° |
| +45° (different azimuth) | −14.09° | 45° |

**Yaw follows every command exactly; pitch never leaves −14.09°, and camera height never leaves 3.04 m.**
The follow rig recomputes pitch and height itself, and no aim call reachable from the debug surface
changes them. Consequences, in order of who cares:

1. **For the harness (the real finding):** **no aim call reachable from `__WOW_DEBUG__` changes pitch or
   camera height**, so every pose a driver can construct is yaw-only over the default 14° downward tilt at
   3.04 m. A player can and does look up (RMB drag, 4.42°-46.11°), so this is filed as **`HOOK-CAMPITCH`** —
   expose pitch and `camDist` on the seam — and not against the game.
2. **For B34 specifically:** **NOT-OBSERVABLE-BY-SEAM**. Sky-side art is testable by a human dragging the
   camera up, and by a driver only once the seam exposes pitch. Verdict is neither PASS nor FAIL from my
   artifact. The UX question that *is* fair and open: a control that gates half the art budget has no
   on-screen hint, so whether players find it is a design question worth an answer.
3. **For every visual row in this report, including my own:** every "pose aimed at X" I wrote controls
   **yaw only**, over a fixed downward tilt. That is why the discipline of *proving the subject is inside
   the frame numerically* mattered — B2 (inverse-distance arithmetic on the board), B8 (sampling inside the
   water's own projected rectangle) and B32 (yaw-sweep tracking, marker agrees with the objective to ~10 px over 500 px of sweep) all survive this
   finding precisely because none of them trusted the pose description. Rows that had relied on "the pose
   says it is looking at the thing" would have been wrong, and I checked which those were: the ones that
   made in-frame proofs are the ones quoted in this report.

And the two instruments I got wrong on the way, because they are the same story again:

* **Reading the camera between frames.** The first version commanded an aim and immediately read
  `matrixWorld`: pitch identical for all commands, which looks like a clamp and *was* one here — but it was
  unprovable as written, because the follow rig recomputes in the frame loop and a synchronous read measures
  the previous frame. Yaw now proves the commands land (90.1° / 0° / 45°), so the constant pitch is a real
  constraint and not a stale read.
* **Reading `+Z` as forward.** three.js cameras look down their local **−Z**; reading column 2 unsigned
  reported a camera looking 14° *down* as looking 14° *up*. A sign error of that kind would have inverted
  every statement above, including "the sky is unobservable" → "the ground is unobservable".

---

## 17. The seat trap: one call reframes every later still, and none of mine took it

The Director found that `teleport(x, z, { seat: true })` moves the camera pitch and **never gives it
back**. Measured on the gate build (`tools/qa/probe_seat_stickiness.cjs`, 12 settled frames after each
step, elevation read from the camera's world forward — positive looks down):

| step | elevation | camera height | `camPitch` written | `camDist` written |
|---|---|---|---|---|
| rest | **14.09°** | 3.04 m | 0.20 | 7.40 |
| teleport + `{face}` (no seat) ×2 | 13.98 / 15.10° | 3.02 / −1.02 m | 0.20 | 7.40 |
| `aimAt` only | 15.23° | −1.03 m | 0.20 | 7.40 |
| **one `teleport(…, { seat: true })`** | **20.70°** | 4.12 m | **0.32** | **8.20** |
| plain 2-arg teleport afterwards | 20.42° | −0.49 m | 0.32 | 8.20 |
| `{face}` teleport afterwards | 21.07° | 4.10 m | 0.32 | 8.20 |
| `aimAt` afterwards | 20.83° | 4.17 m | 0.32 | 8.20 |
| `teleport(…, { seat: false })` | 20.83° | 4.13 m | 0.32 | 8.20 |
| `frame(mobId)` | 20.70° | 4.13 m | 0.32 | 8.20 |

So it is sticky **in the sense that matters**: the written pitch never returns to 0.20, and no seam call
restores it (`seat: false` does not undo it — `reseat` only ever *writes* the seat constants, never an
inverse). It is not a frozen angle: the observed elevation wobbles 20.42-21.07° the way the resting
elevation wobbles 13.98-15.23°, because terrain height and wall collision compose into the spring. A
strict "value unchanged" test reports `sticky = false` on that wobble and would be wrong — **the invariant
to assert is `camPitch_written`, not the angle.**

**Two ways in, not one.** `teleport(…, { seat: true })`, and **`__WOW_DEBUG__.frame(id)`** (`Runtime.ts:419-428`),
which calls `reseat({ face, seat: true })` internally. `frame` is the dangerous one: its docstring says
"orbit the camera onto a mob/npc", and the seating is a parenthetical. A scenario that frames one mob
early and then shoots stills is silently at 20.7° for the rest of the page.

**Did any of my graded stills take it? No — and that is now measured, not argued.** My rows contain zero
`seat: true` and zero `frame(` call sites, but a grep is an argument, so the row now carries a
`camera_framing` block per pose and every pose was re-shot on the gate build:

| pose | elevation | `camPitch` written | `camDist` | seated |
|---|---|---|---|---|
| b8_bridge_river | 14.09° | 0.20 | 8.00 | false |
| b8_first_pose_invalid | 14.09° | 0.20 | 8.00 | false |
| b33_abbey_floor | 14.08° | 0.20 | 8.00 | false |
| b33_mine_floor | 14.05° | 0.20 | 8.04 | false |
| b34_sky | 13.97° | 0.20 | 8.17 | false |
| b3_mine_entrance | 14.01° | 0.20 | 8.11 | false |
| b30_mine_chamber | 14.99° | 0.20 | 6.17 | false |

The mine chamber's short distance (6.17 m) is the spring colliding with the room, not a seat; its
elevation moved 0.9°, five times smaller than a seat's 6.6° step, which is why the guard threshold sits at
1.5° and flags nothing here.

**One correction back, on the provenance rather than the conclusion.** His four conclusions all reproduce:
`__WOW_DEBUG__.face` is undefined, `face` is a `teleport` option, `aimAt(x, z)` is the standalone yaw
command, and seating moves pitch and is sticky. But the docstring is not the source of the confusion — at
the gate SHA *and* at `main` `d4d162e`, `Runtime.ts:190-194` reads *"B15: optional framing controls for
`__WOW_DEBUG__.teleport` … face — [x, z] world point to turn the camera toward"*, i.e. it correctly
describes both as options; nothing in the file calls `face` a method. The documentation gap worth fixing is
the one above: **`frame(id)` does not warn that it seats.**

---

## 18. Quotability: every repeated number in this round, with its tier and its spread

The Director asked for the treatment I asked him for — each number quoted with its spread **and the tier it
was measured at** — so this is every row I have more than one sample of, recomputed from the committed
artifacts rather than from memory. Where an artifact never recorded the tier, that is said instead of a
variance being invented.

| metric | n | values | tier / governor state at measurement | repeatability | quotable form |
|---|---|---|---|---|---|
| fps, tier **locked full** (`renderScale` 1.0) | 4 | 1.7 / 1.6 / 1.6 / 1.7 | locked `full`, scale declared 1 | **1.06×** | **1.6-1.7 fps** |
| fps, tier **locked low** (0.85) | 4 | 2.4 / 2.4 / 2.4 / 2.3 | locked `low` | 1.04× | **2.3-2.4 fps** |
| fps, tier **locked minimal** (0.55) | 4 | 4.3 / 4.1 / 4.3 / 4.1 | locked `minimal` | 1.05× | **4.1-4.3 fps** |
| fps, **gate basis** (adaptive, governor free) | 2 | 4.3 / 4.6 | settled `minimal`, 0.28 Mpx | 1.07× | **4.3-4.6 fps**, `>250 ms` = **27.1 % / 23.8 %** |
| fps, **native** basis (scale forced 1.0) | 2 | 1.6 (1.6,1.6) / 1.7 (1.5,1.7) | forced scale 1.0, art frame locked | 1.06× | **1.6-1.7 fps**, **100 %** over 250 ms |
| Forma props, **default tier** | 2 | children 19/19 · meshes 98/98 · tris 13 498/13 498 | census taken at boot, **before any governor step** | **exact** | 19 / 98 / 13 498, *with the census-time tier stamped* |
| Forma props, **minimal tier** | 2 | 8/8 · 53/53 · 6 804/6 804 | explicit re-read with `?tier=minimal` | **exact** | 8 / 53 / 6 804, cost **+45** last-frame draws |
| B2 inverse-distance (near width) | 2 | 284.9 px @9.29 m · 284.2 px @9.31 m | tier not recorded; geometric, dressing-independent | **0.25 %** | 284-285 px |
| B2 predicted-vs-measured far width | 2 | predicted 104.8 vs measured 103.7 in **both** | as above | residual **−1.05 %** twice | the arithmetic holds, not a pixel claim |
| B8 water b − g, **dressing drawn** | 4 | −0.0320 / −0.0319 / −0.0325 / −0.0318 | `render scale 80 %` ×2, `65 %` ×2 — scale differs, value does not | **1.02×** | **−0.032 ± 0.0004** |
| B8 water b − g, **dressing reduced** | 2 | −0.0866 / −0.0901 | `reduced (render 85 %, far 260, dressing reduced)` | 1.04× | **−0.088 ± 0.002** |
| B3 frame mean, dressing drawn / reduced | 4 + 2 | 0.183-0.184 / 0.2135-0.2139 | same split as B8 | 0.4 % / 0.2 % | 0.183 or 0.214, **by state** |
| B3 entrance σ, dressing drawn / reduced | 4 + 2 | 0.051-0.056 / 0.0717-0.0721 | same split | 9 % / 0.6 % | PASS either way (> 0.05) |
| B31 frame ≤ 2 % grey | 6 | 0.0072 / 0.0086 / 0.0089 / 0.0090 / 0.0093 / 0.0093 | spans both dressing states | 1.3× | **≈ 0.9 %, always ≪ the 25 % threshold** |
| B30 ground lattice | 3 stills | none detected, 3/3 | detector self-tests first | 3/3 | **no significant lattice** |
| gm `hours → t01` | 2 | 9/9 exact, out-of-range clamps, determinism exact | tier not relevant | **exact, twice** | **CONVERSION_CORRECT** |
| B38 corpse-click loot rate | 7 runs + Director's probe | Mine: 15 recorded attempts (all in-bounds, all pick-confirmed on a corpse) = **9 valid tests (4 LINK-2 drops, 5 opens) + 6 re-clicks on already-looted corpses** (§9 items 19-20). His: 15 clicks on 15 distinct corpses, all valid. | tier not recorded (input timing–bound, not fill-bound) | per-row opens 0 %-100 % | **pooled valid-only 9/24 = 37.5 % (Wilson 21.2-57.3)**; mine valid-only 4/9 = 44 % (18.9-73.3); raw pooled **9/30 = 30 % (Wilson 16.7-47.9)** — the README's "9/29 = 31 %" does not match my artifacts, which hold 15 raw attempts, not 14 |
| TTK, Kobold Vermin, shipped kit | 7 kills | 6.0 / 6.02 / 6.2 / 6.4 / 8.1 / 8.1 / 8.13 `sim` s | Daytona `minimal` and on-host; sim clock | **1.36×** | **median 6.4 s, range 6.0-8.1 s** |
| XP per kill | 7 | 35 (×6), 40 (×1) | — | near-exact | **35** |
| B35 bag capacity / HUD slots | 2 | 6 and 6 | tier not recorded | exact | 6 / 6 |
| B35 reward into a full bag | 2 | gate wave: 0 → 6 → **8**; earlier diagnostic wave: `reward_survives_full_bag: false` | **different waves, different SHAs** | **disagrees** | only the gate-wave number is attributable; the older row predates the bag fix |
| L2 survivability, max damage in one fight | 81 eng. | 52 / 54 / 54 / 53 (per-run max of `damage_taken_this_fight`) | on-host, adaptive, ~4-9 fps | 1.04× | **52-54** |
| L2 survivability, total damage per run | 4 | 152 / 180 / 224 / 287 | driver policy differed per draft | **1.9×** | **not a game constant — chase variant is in the artifact** |
| L2 survivability, HP low-water | 4 | 8 / 12 / 38 / 92 | ditto | driver-bound | deaths **0/81**; the HP figure is the driver's policy, not the camp's |
| Camera elevation, resting | 3 probes | 14.09° / 14.09° / 13.97-15.18° across poses | any (pitch not driver-settable) | ±0.6° | **14.09° resting; assert `camPitch_written`, not the angle** |

### What this changes about what I already published

**My "2.8× spread, governor settles per run" line was the right phenomenon and the wrong cause.** With six
samples instead of three, the B8/B3 numbers do **not** scatter with tier or render scale — the four runs
*without* `dressing reduced` sit at −0.032 ± 0.0004 **even though their render scales differ (80 %, 65 %,
65 %, 80 %)**, and the two runs *with* it sit at −0.088. So these pixel metrics are reproducible to 0.2-5 % and
the jump is a **discrete scene-content change** (the governor stops drawing dressing), not measurement
noise. The honest consequence is stronger than "quote the sign": a pixel metric is quotable to two
significant figures **if and only if the governor state is stamped**, and the state is one field in the
`b17_b24_governor` row I already record. `−0.0316` is still not quotable, but not because it was noisy —
because it was a **dressing-drawn** number presented as if dressing state did not exist.

**And my B38 denominator was worse than off by one — it was the wrong set.** My first recount of the seven
committed artifacts gave 15 in-bounds pick-confirmed attempts, 5 openings, 4 game-side drops, and I started
writing "pooled 4/15 = 26.7 %". Stopping to classify the 15 by the per-attempt records instead of the row
counters killed that: each row fires up to three clicks at **the same corpse**, and after one click opens
and loots it, the remaining clicks test a looted corpse, not the claim. Nine of the fifteen are valid tests
— four LINK-2 drops ("click queued, pick returned the corpse, `openLoot` never called", zero harness
failures) and five openings; the other six rode in the denominator unnoticed (§9 items 19-20). The quotable
form is therefore **4 fully-attributed drop events, drop rate 4/9 = 44 % on valid tests**, with
intermittency independently reproduced inside two sandboxes (rows `c`, `e`: same corpse, one open, one
drop). The Director then audited his own probe the same way and found **15 clicks on 15 distinct corpses, max
one click per corpse, 0 empty** — so his denominator is fully valid and the honest cross-instrument figure is
**pooled valid-only 9/24 = 37.5 % (Wilson 95 % 21.2-57.3)**. Overlapping intervals make the defensible sentence
"no evidence the two instruments disagree", not "they agree" — at n = 9 and n = 15 nothing else could be
detected either way. The README's raw-pool row reads **9/29 = 31 %**, but my committed artifacts hold **15**
raw attempts, not 14 (the 14 was my earlier chain-trace run's own denominator, not my census); the raw pool
is **9/30 = 30 % (Wilson 16.7-47.9)** and should read that way — and the "16.7-49.2" I first attached to that
row was my own transcription error, not a second method: my re-audit script printed `9/29 -> 17.3-49.2` and
`9/30 -> 16.7-47.9` on consecutive lines and I carried the 49.2 from the line above onto the 9/30 row, so the
mixed interval belonged to neither (the Director's Wilson recompute of 47.9 was right and is what stands).
None of it changes B38's verdict (open, game-side,
intermittent, fully attributed) — only the percentage was unstable.

**One pattern worth stealing for the prop-census problem.** My Forma counts came out byte-identical across
two waves because the row takes the census **at boot, before any governor step**, and then does a *separate*
explicit `?tier=minimal` re-read, labelling each. The Director's 80-vs-98 disagreement is what happens when
one census runs late. Stamping census-time tier is cheaper than locking the governor.

### Rows I cannot give a spread for, said plainly

`b35` HUD-slot equality, B32's sweep test, B31's scene-graph black-mesh scan, the B39 nameplate/window
stacking, and every `#markers` DOM read are **single-sample**: they are structural claims (a value is 6, an
element is or is not a child of another) and repetition would not change them, but I have not repeated them,
so no variance is available and none should be assumed. The B32 case shows why that is not complacency: a
*structural-looking* pixel test there did flip, which is why it now carries three runs and a refusal
condition instead of one number.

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
