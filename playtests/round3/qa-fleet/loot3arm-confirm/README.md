# loot3arm-confirm (`qa3-gate-confirm`, task_508b64 — lane qa-review-daytona-fleet)

One question, difference-circuit shape (the same instrument that printed loot3arm's
B-vs-C = +133.5 ms @ equal 0.92 Mpix):

> Did `bc9ce56` (footprint gate on the mine's four lantern PointLights) close the
> Abbey cost? Re-measure G (gated) vs P (pre-gate) vs M (main tip), plus the B1
> locked pair against the pinned baseline A (`abd1a97`), and walk the boundary once
> so the recompile hitch is priced.

## Arms (owner amendment msg_4c137c0d5a17 — TWO instruments, one worker)

| arm | ref | sha | served bundle (asserted 2x) | how built |
|---|---|---|---|---|
| **G** | lane tip bytes `1858597` | `18585978b05d…` | `index-IdBvV_YL.js` | **lane's PREBUILT dist, never rebuilt** (`git diff 1858597..f413646 -- src public index.html` = empty, so the worktree dist IS the stamped artifact; page reports build `1858597`) |
| **P** | `bc9ce56^` | `54f8c2e0097b…` | `index-DDecfcJQ.js` | host build `BUILD_SHA=54f8c2e` (my tar; bundle == loot3arm's Btip by content hash — lineage) |
| **M** | main tip named by the task | `9c9fc0da56dc…` | `index-KSe5KmeO.js` | host build `BUILD_SHA=9c9fc0d` |
| **A** | loot3arm pinned baseline | `abd1a9768bc4…` | `index-DYiXqbE8.js` | host build `BUILD_SHA=abd1a97` (B1's reference; bundle name matches loot3arm's arm-A) |

P carries the Loot.ts reach-line commit (1858597) too — the same +8.5 ms < 17 ms
B-interleave constant loot3arm already measured fps-neutral, so P−M isolates the
LIGHTS with that constant folded in; stated once, here.

Pose rows: `wave_gpma/` — G1,P1,M1,A1,G2,P2,M2,A2 alternating (2 reps/arm, the
loot3arm interleave design). `abbey_fps_gate.cjs` = byte-faithful copy of
`../loot3arm/abbey_fps_loot3.cjs` (measurement path untouched — the quarter-D arm
was dropped, it is never enabled here) + TWO marked deltas: an **identity fence**
(served script tag names `AB_EXPECT_BUNDLE` and `window.__northshire.build ==
AB_EXPECT_BUILD` before any measurement; mismatch = failed phase, never a silent
arm) and a **light-loop census** every phase (`lights_in_light_loop` =
ancestor-effective visible chain = three.js projectObject's pushLight condition;
mine lanterns split by colour 0xffb066 like the owner's own `r3light_census.cjs`).

WALK row: **`wave_walk_c/qa3-l2gate-W1c` (PASS)** — ONE walking row on G's bytes
(`walk_crossing.cjs` v3, `?tier=full` so pixels are frozen while the camera moves;
held-key legs IN and OUT, rule 11; sampler carries position+camYaw per sample, rule 18;
the gate's own 0↔4 lantern flip is the boundary event, frame cost before/around/after
each flip reported, sustained inside-vs-outside with flip windows ±3 s excluded). The
approach is POSED at (8,−72) outside the r=34.4 footprint (38.6 m) in the yard segment
the lane's own `tools/r3mine_walk.cjs` proves walkable; both boundary crossings
(0→4 at 32.9 m, 4→0 at 35.5 m) are WALKED. No fixed-pose claims.
Earlier attempts kept as evidence, not verdict: `wave_walk_a1_stalled/qa3-l2gate-W1`
(v1, straight-line route, stalled at (4.0,−11.2)) and `wave_walk_b/qa3-l2gate-W1b`
(v2, mineN road spline, stalled at (−1.6,−11.9) after 4 steer-nudges — same terrain
barrier twice near z≈−12; rule 19 says stop hammering that route, so v3 crosses in the
lane-proven yard instead).

## Pre-registered classification (stated before rows arrived)

Task text said `|G-P|` within noise for gate_confirmed — self-contradictory (P is
pre-gate; a working gate makes G−P = MINUS the class). Asked the coordinator
(msg_06d866818bb4); **coordination confirmed the coherent axis is baseline-relative
and that the task line was a spec bug** (msg_69af162474ab):

* `gate_confirmed`: |G−M| within the interleave-noise ceiling **AND** P−M inside
  the +75..200 ms window (the published +125-133 class) **AND** census G-mine-lanterns
  = 0 < P. G−A checked in the same shape (owner's B1 rule, adopted verbatim).
* `gate_failed`: G−M stays above the noise ceiling in P−M's slow direction — name
  the residual, read the light census for whether lights still enter the loop.
* `inconclusive`: noise swallows the gaps; spreads printed (rule 19).

`G−P` is the **mechanism delta** — printed and quoted, never classified. Noise
ceiling = max of this wave's same-artifact interleave spreads and loot3arm's
published ~50 ms locked (17 ms adaptive) ceiling. All arithmetic and both the
G−P/P−M/G−M quotients come from `build_verdict_gate.py` over committed telemetry only.

## Hygiene deviations, named (rule 10 shape)

1. **Runner = scratch copy.** `tools/daytona` copied to `/tmp/opencode/gateconf/daytona`;
   `run_playtest.py` there has the two **conflict-marker regions committed into main by
   `9c9fc0d`** (`<<<<<<< HEAD` at lines 421/442/450, 486/514/521 — python import crash,
   fleet-wide) resolved to the HEAD side. The shared `tools/` in this worktree were NOT
   edited (lane rule); the marker in origin/main's tracked tools/ is reported to the
   Director via worker_done. Wave rows themselves ran through the unmodified
   `qa_fleet` pipeline (served_assert, ledger, warm snapshot `wow-pt-warm-08007833a9`,
   preflight per stage, delete in finally).
2. `abbey_fps_gate.cjs` was edited once (dropping the never-enabled `phaseQuarter`
   call) AFTER the first pose rows began uploading; the change is inert code no row
   ever executed — measurement path is unchanged for every row.
3. The lane's G worktree was read-only throughout (`git archive HEAD` + `dist` tar
   are reads); no build ever ran against it.

## Reproduce

```sh
python3 playtests/round3/qa-fleet/loot3arm-confirm/build_verdict_gate.py \
    --root playtests/round3/qa-fleet/loot3arm-confirm \
    --dest playtests/round3/qa-fleet/loot3arm-confirm
# re-emits TABLE.md + arithmetic.json and prints the quotients, census, noise and verdict
```
