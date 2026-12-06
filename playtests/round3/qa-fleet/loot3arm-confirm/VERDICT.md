# loot3arm-confirm VERDICT — did the mine lantern footprint gate close the Abbey cost?

**Measured 2026-12-06T01:13–01:27 UTC · 8 Daytona pose rows (`abbey_fps`-family idle-at-pose,
warm snapshot `wow-pt-warm-08007833a9`, 4 CPU / 8 GiB SwiftShader WebGL2, protocol
`qa-fleet/1`, boot_class warm) + 2 WALK-CROSSING rows · every row `served_assert.match == true`
AND the in-page identity fence (`served script tag == arm bundle`, `__northshire.build == arm
sha`) passed · zero UNMEASURABLE rows in wave_gpma.**
Re-print every number from committed telemetry with the command at the bottom.

## Verdict (pre-registered classes; axis G-vs-M confirmed by the coordinator, msg_69af162474ab)

**`gate_confirmed`.**

* `|G−M| = 0.0 ms` at equal 0.92 Mpix — the gated build costs the Abbey EXACTLY what main tip
  costs, inside a noise ceiling of 100 ms (this wave's worst same-artifact interleave spread,
  M arm; loot3arm published 50 ms — both far above 0).
* `P−M = +150.0 ms` — the pre-gate build reproduces the published +125–133 ms mine-merge class
  (pre-registered window 75–200 ms), i.e. the cost was really there under this wave's conditions.
* Light-loop census, mechanism independent of frame time: mine lanterns in the light loop
  `G [0, 0]` vs `P [4, 4]` vs `M [0, 0]` vs `A [0, 0]`; total loop lights 7 vs 11. `G` and `P`
  carry the IDENTICAL structural census (209.0k tris / 673 draws) — the gate moves the light
  COUNT and nothing else. The +150 ms with draws identical IS the light loop.
* Owner's B1 rule (adopted verbatim): `G−A = 0.0 ms` (A = `abd1a97` host build, the pinned
  loot3arm baseline, census 207.3k/671 = exact arm-A class) AND census VISIBLE=0 at the Abbey
  → gate works, **merge fires**.

## Per-arm result (mean of the 2 interleaved reps; all rows admissible)

Idle at the Abbey plaza pose `teleport(0,22) aimAt(0,-2)`, CSS 1280×720; `locked_full` freezes
the governor so every arm pays the SAME measured 0.92 Mpix — any p50 gap there is NON-pixel
cost by construction (the same difference circuit that printed loot3arm B−C = +133.5 ms).
Full per-row × phase table with loadavg pairs + light census: `TABLE.md`.

| arm | ref (asserted twice) | locked p50 ms @ 0.92 | locked fps | native p50 ms | adaptive fps @0.15 | lights loop / of-mine | census tris/draws | loadavg l1 start→end |
|---|---|---|---|---|---|---|---|---|
| **G** gated tip | `1858597` lane PREBUILT `index-IdBvV_YL.js` | **550** (517, 583) | 1.8 | 583 | 5.3 | **7 / 0** | 209.0k / 673 | 13.5 → 20.6 |
| **P** pre-gate | `54f8c2e` = `bc9ce56^`, host build `index-DDecfcJQ.js` | **700** (700, 700) | 1.4 | 691.5 | 4.8 | **11 / 4** | 209.0k / 673 | 17.4 → 17.4 |
| **M** main tip | `9c9fc0d`, host build `index-KSe5KmeO.js` | **550** (600, 500) | 1.9 | 500 | 5.8 | 7 / 0 | 253.0k / 1144 | 12.3 → 9.8 |
| **A** pinned baseline | `abd1a97`, host build `index-DYiXqbE8.js` | **550** (583, 517) | 1.8 | 508.5 | 5.6 | 7 / 0 | 207.3k / 671 | 7.9 → 10.4 |

The three quotients at equal measured pixels (locked_full, all rows `equal_pixel_circuit == true`):

```
G − P = −150.0 ms   (the MECHANISM delta: the gate removes exactly the class it was priced at)
P − M = +150.0 ms   (class reproduction: loot3arm published +125.0/+133.5; window 75–200)
G − M =    0.0 ms   (the CLASSIFIER: gated == main tip at equal px, |gap| ≤ 100 ms noise ceiling)
G − A =    0.0 ms   (owner's B1 shape: gated == pinned arm-A baseline, census 0)
P − A = +150.0 ms   (cross-check against the second baseline: same class from both references)
```

SAME-ARTIFACT INTERLEAVE NOISE (run-to-run p50 spread at 0.92 Mpix): G 66 · P 0 · M 100 · A 66 ms
⇒ this wave's ceiling = 100 ms (loot3arm published ≈50); P replicated to 0 ms. The classifier gap
(0) and the class gap (+150) sit on OPPOSITE sides of the worst ceiling — the classification does
not depend on which ceiling you trust.

## Arms, identity, hygiene

| arm | ref | sha (full) | what it isolates |
|---|---|---|---|
| **G** | `fix-loot-quests-mine` bytes at `1858597` (gate + reach line) | `18585978b05d…` | the GATED build as the lane ships it — **the lane's PREBUILT dist, never rebuilt here** (`git diff 1858597..f413646 -- src public index.html` empty; every row's page reported build `1858597`) |
| **P** | `bc9ce56^` (= `54f8c2e`) | `54f8c2e0097b…` | the same tip MINUS the light gate MINUS the reach line — my host build `BUILD_SHA=54f8c2e`; its bundle `index-DDecfcJQ.js` is loot3arm's Btip by content hash (lineage). The reach line is the constant loot3arm already measured at +8.5 ms < 17 ms interleave (fps-neutral); folding it into P is disclosed once, here |
| **M** | main tip named by the task | `9c9fc0da56dc…` | the control. NOTE: `9c9fc0d` carries the combat-feel replay (+Training dummies: census **253k tris / 1144 draws**, NOT the ≈207.3k/671 arm-A class the task expected). It is still a valid classifier arm (same pose, same measured pixels, lights 0) — the census deviation is stated, not hidden |
| **A** | loot3arm's pinned baseline | `abd1a9768bc4…` | B1's reference, host-built here; bundle name AND census (207.3k/671) match loot3arm's arm-A exactly |

Adaptive rows (secondary, same as loot3arm): all arms settle `tier=minimal` 0.15 Mpix; P is
slowest (4.8 fps, 7–9 % >250 ms) with no arm near the ≥10 fps bar — that is the standing
whole-game SwiftShader condition, not a gate artifact.

## WALK-CROSSING (`wave_walk_c/qa3-l2gate-W1c`, PASS) — the boundary priced separately

Honest label: **ONE walking row, no pose-protocol claims**. `tier=full` (0.92 Mpix frozen while
the camera moves), keys held (`w`, NO sprint), sampler 4 Hz carrying **position + camYaw** per
sample (rule 18), gate flip 0↔4 lanterns read from the live ancestor-effective scene (rule 11:
the crossing event is walked). v1 (`wave_walk_a1_stalled`) and v2 (`wave_walk_b`) both stalled
at the same terrain barrier near (0,−12) on the straight/road routes — named blockers kept,
no verdict made of them (rule 19); v3 crosses in the yard segment the lane's own
`r3mine_walk.cjs` proves walkable. **The approach is POSED** (teleport to (8,−72), 38.6 m from
the anchor — outside the footprint); every crossing below is walked. The gate's shipped set was
read back live: `{x:8, z:−110.6, r:34.4, lights:4}` — matching `bc9ce56`.

The gate's own flips, from the sampler (the game's toggling, not my radius arithmetic):

| flip | phase | position | gate dist | max frame ±2.5 s | local steady p50 (before) | hitch above local steady |
|---|---|---|---|---|---|---|
| 4→0 | boot-settle (first gated update at spawn) | (−12, 52) | 163.8 m | **2083 ms** | (boot frames — not attributed; three.js first-compile rides along) | — |
| 0→4 | **leg_in** (walked south into the radius) | (8, −77.7) | **32.9 m** ✓ <34.4 | **733 ms** | 217 ms | **≈ +516 ms, one-time** |
| 4→0 | **leg_out** (walked north back out) | (8, −75.1) | 35.5 m ✓ >34.4 | **1217 ms** | 500 ms | **≈ +717 ms, one-time** |

Flip-at-distance 32.9/35.5 m against the shipped r = 34.4 m is the mechanism confirming itself
with the walker's own feet. Sustained (flip windows ±3 s excluded, same build, same measured
pixels both sides): inside 300 ms p50 (n=297) vs outside 283 ms p50 (n=101) — these windows
contain WALKING frames at a different pose (motion + near geometry ride in), so they are NOT
the idle-attribution number; the locked_full pose rows are the instrument for that. The crossing
hitches are: **sub-second (0.5–0.7 s above local steady), one-time per boundary event**; against
the pose-row steady saving of 150 ms/frame at the Abbey, the hitch re-earns itself within a few
seconds of play outside the footprint — the measured shape the owner's pre-stated ladder
("two lanterns ~0.25 fps back") hangs on, at sub-second cost. **They decide; I measured.**

## Caveats, kept honest

1. M's census deviates from the task's stated arm-A-class expectation (253k/1144 — main tip
   moved past the loot3arm era with combat-feel content). The classification survives because
   P−M and G−M are measured AT THE POSE with identical measured pixels and the census column
   shows lights 0 on M; and because A (the true arm-A lineage, 207.3k/671) gives the SAME
   verdict shape (G−A = 0, P−A = +150).
2. Candle-pool lights (0x9dff6a, 3 pooled) are in the loop identically on ALL FOUR arms (the
   register's "candle-lights datum", routed to its own owner) — they cannot bias a between-arm
   gap; they are a separate open lever, visible in every `lights loop = 7`.
3. This wave's noise ceiling (100 ms) is worse than loot3arm's (50 ms) — a noisier window; it
   made the wave's own number the binding yardstick rather than borrowing the published one,
   and both ceilings classify identically.
4. Runner hygiene: waves ran through a **scratch copy** of `tools/daytona` because
   **origin/main tip carries committed conflict markers in tracked `tools/daytona/run_playtest.py`
   (from the `9c9fc0d` replay) — a fleet-wide runner import crash**; the shared `tools/` were not
   edited (lane rule); the resolution was to the HEAD side and is documented in this dir's
   README. This file's rows ran the untouched `qa_fleet` pipeline (served_assert, ledger
   `l2gate`, warm snapshot, preflight, delete in finally, teardown verified 0 leaks).

## Falsifiable re-print (from committed telemetry only, no sandbox)

```sh
python3 playtests/round3/qa-fleet/loot3arm-confirm/build_verdict_gate.py \
    --root playtests/round3/qa-fleet/loot3arm-confirm \
    --dest playtests/round3/qa-fleet/loot3arm-confirm
# re-emits TABLE.md + arithmetic.json and prints per-arm locked p50s (G 550 / P 700 / M 550 /
# A 550), the quotients (G-P -150, P-M +150, G-M 0, G-A 0, P-A +150), the light census
# (loop 7/11/7/7, mine 0/4/0/0), the noise spreads (G66 P0 M100 A66) and the verdict class;
# the walk section re-prints flips + crossing windows + sustained inside/outside.
```
