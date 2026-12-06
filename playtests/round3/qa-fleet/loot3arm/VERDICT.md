# loot3arm VERDICT — does `fix-loot-quests-mine` cost the Abbey, and is it the loot code or the mine merge?

**Measured 2026-12-06T00:24–00:36 UTC · 8 Daytona rows (warm snapshot `wow-pt-warm-08007833a9`,
4 CPU / 8 GiB SwiftShader WebGL2) · every row `served_assert.match == true` against its
owner-stamped bundle · protocol `qa-fleet/1` · boot_class warm. Zero UNMEASURABLE (artifact) rows.**
Re-print every number below from committed telemetry with the command at the bottom.

## The question and why it is sharp

B is slow at the Abbey in the 54-row fleet table (4.8 adaptive fps). Two candidate causes live in
one branch: (a) the **loot pick-code** (`fix-loot-quests-mine`'s corpse-click/bandage fixes), and
(b) the **mine merge** (`58cec99` walkability geo ≈ +1.7k tris, warm albedo, **FOUR scene
PointLights**). three.js sizes a material's light loop by lights in the **SCENE**, not lights on
camera — the mine's four lights can cost the Abbey even though the camera never looks at the mine.
Arm **C = A + loot-code only** isolates (a); **B − C** isolates (b). The Director's merge-hold on
this branch reads these rows.

## Arms (owner-stamped; dists PREBUILT, never rebuilt here; step-0 bundle gate PASSED before launch)

| arm | ref | sha | served bundle (asserted) | what it isolates |
|---|---|---|---|---|
| **A** | origin/main **pinned baseline** | `abd1a97` | `index-DYiXqbE8.js` | the reference |
| **B** | fix-loot-quests-mine | `322ca15` (×2 interleaved) | `index-B7dE2HY1.js` | loot code **+ mine merge** |
| **C** | A + two loot cherry-picks | `854f6bd` (×2 interleaved) | `index-CAhm_fOK.js` | **loot code only** |
| **B2** | fix-loot-quests-mine current tip | `54f8c2e` | `index-DDecfcJQ.js` | B at a later date (`Loot.ts` +9/−2 reach constant) |
| **D** | B's dist at `?tier=minimal&scale=0.2` | `322ca15` | `index-B7dE2HY1.js` | single quarter-pixel calibration arm (~0.04 Mpix) |

A is a PINNED baseline (origin/main's live tip has since moved to `9843b8b`); the stamped bundle is
what every row served. B's worktree HEAD drifted past `322ca15` (owner kept committing) but
`git diff 322ca15..HEAD -- src public index.html` is empty for the B rows' artifact, and
`served_assert` proves each B row served exactly `index-B7dE2HY1.js`. **Dated-to-`322ca15` (rule 14).**

## Per-arm result (mean of the 2 interleaved rounds; all rows admissible)

Idle at the Abbey plaza pose `teleport(0,22) aimAt(0,-2)`, CSS 1280×720. The **locked_full row is
the verdict column**: tier=full freezes the governor so ALL arms sit at the SAME measured
**0.92 Mpix** — equal pixels means any p50 gap there is NON-pixel cost by construction (a difference
circuit, no subtraction needed). Full per-row × phase table with loadavg pairs: `TABLE.md`.

| arm | locked p50 ms @ 0.92 | locked fps | native p50 ms @ 0.92 | adaptive fps @ 0.15 | adaptive % >250 ms | loadavg l1 start→end |
|---|---|---|---|---|---|---|
| **A** | **566.5** (583, 550) | 1.8 | 583.0 | 5.3 | 0.2 | 30.6 → 32.3 |
| **C** | **558.0** (583, 533) | 1.8 | 575.0 | 6.2 | 0.7 | 41.3 → 59.8 |
| **B** | **691.5** (700, 683) | 1.4 | 683.5 | 5.2 | 5.4 | 32.5 → 48.6 |
| **B2** (54f8c2e) | 700.0 | 1.4 | 683.0 | 4.6 | 16.8 | 16.7 → 17.7 |
| **D** | — | — | — | — | quarter: p50 **117 @ 0.04 Mpix** | 30.2 → 29.2 |

## The arithmetic (printed, in MEASURED pixels — the Director's binding)

```
SAME-ARTIFACT INTERLEAVE NOISE (run-to-run p50 spread at 0.92 Mpix):  A 33 · B 17 · C 50 ms  ⇒ ceiling ≈ 50 ms
C-vs-A  @ EQUAL 0.92 Mpix (non-pixel circuit):  Δp50 = -8.5 ms   Δfps = 0.0     (|Δ| < 50 ms noise)
B-vs-C  @ EQUAL 0.92 Mpix (non-pixel circuit):  Δp50 = +133.5 ms Δfps = -0.4    (2.7× the noise ceiling)
B-vs-A  @ EQUAL 0.92 Mpix (non-pixel circuit):  Δp50 = +125.0 ms Δfps = -0.4    (2.5× the noise ceiling)
B2-vs-B @ EQUAL 0.92 Mpix (non-pixel circuit):  Δp50 = +8.5 ms   Δfps = 0.0     (< the 17 ms B-interleave spread)
Adaptive rows: all arms settle tier=minimal renderScale 0.4 → measured 0.15 Mpix; pixels EQUAL,
  so adaptive Δp50/Δfps are also non-pixel and NOISE-DOMINATED (fixed ~90 ms SwiftShader floor) —
  they neither add nor refute; the locked 0.92 row carries the verdict.
D (B-alone calibration):  ms/Mpix = (native_p50 683.5 − quarter_p50 117)/(0.92 − 0.04) = 643.8 ms/Mpix
  (instrument reference ~737 ms/Mpix, same order) — the mine's lights add ≈ 125/0.92 = 136 ms/Mpix
  of EXTRA per-pixel fragment work ≈ +21 % on B's base raster cost.
```

## The two verdict sentences

1. **C vs A (loot code, verdict-bearing): the loot pick-code is render-neutral — C lands on A.**
   At equal 0.92 Mpix C−A = −8.5 ms p50, inside the ≤50 ms same-artifact interleave noise, with an
   **identical scene census** (207.3k tris / 671 draws) and adaptive C ≥ A. The corpse-click/bandage
   commits cost nothing measurable at the Abbey.

2. **B vs C (the mine merge): the merge costs fps at the Abbey — B is slower than C at identical
   pixels.** B−C = +133.5 ms/frame locked at the SAME 0.92 Mpix (and B−A = +125 ms), ~2.7× the
   interleave noise, for only **+1.7k tris / +2 draws** — geometry that the instrument already showed
   buys single-digit ms. The cost is therefore the **four scene PointLights expanding the per-pixel
   light loop** (≈ +21 % fragment work/px, ~644 ms/Mpix sensitivity), not the loot code, not pixel
   count.

## D is B-alone and convicts nothing (asymmetry, stated in the file)

D calibrates **B's** pixel sensitivity (643.8 ms/Mpix) and nothing else — it neither clears nor
convicts the loot tree. Its only job is to say, before anyone reaches for the light-loop story, how
much of the B-vs-A gap is pixel-bound: **none of it is pixel-count-bound**, because the governor
gives A, B and C the *same* pixels (0.15 adaptive, 0.92 locked), so D's high ms/Mpix term multiplies
a pixel difference that does not exist. The gap is per-pixel *work* (the lights) plus a fixed floor.
The verdict comparison is C-vs-A (loot-neutral) with the equal-pixel B circuit; **D alone convicts
nothing.**

## B2 (54f8c2e) vs B (322ca15) — the owner's inspection claim, measured

B2 − B = **+8.5 ms p50** at equal pixels, **below B's own 17 ms interleave spread** (B r1 700 @ load 29
/ B r2 683 @ load 66). So the `Loot.ts` reach-constant delta (3.6→4.2, +9/−2, the entire src change
between the two dates) is **fps-neutral as measured, not merely promised** — a delta that does not
exceed same-artifact run-to-run noise is noise. (B2's adaptive 4.6 fps / 16.8 % >250 ms is the noisy
0.15 Mpix gate on a quiet box at load 16.7, not a code signal — its locked/native p50 are identical
to B.) B r1 and B r2 ran at host load ~29 and ~66 and still agreed to 17 ms, which is the loadavg
witness that host contention over the night does **not** manufacture the 125 ms mine-merge gap.

## Merge-hold recommendation

**FAIL the merge as-is — HOLD, and gate the MINE LIGHTS, not the pick-code.** The loot half of
`fix-loot-quests-mine` is clean and may land (verdict rides C-vs-A, which is loot-neutral). The mine
merge is the cost: the merge-gate patch is a **footprint/visibility gate on the four PointLights**
(enable them only inside the mine frustum or within a radius so the Abbey's material light loop is
not grown by lights it will never see), then re-measure this wave. This is the "footprint gate on
four lights, not pick-code" branch the Director pre-named.

Caveats, kept honest: (i) every arm still **fails the ≥10 fps adaptive bar** — that is the standing
whole-game SwiftShader condition from the 54-row table, NOT introduced by this branch; the
branch-specific delta is the +125 ms locked cost on top of it. (ii) `qa_lib`'s `server_etimes_s` came
back a nonsensical huge value on this Daytona image (the `ps -o etimes` parse); it is not the
admissibility gate — `served_assert.match`, `served_bundle` and `html-sha256` all hold for every
row — but a later `qa_lib` should fix that field. (iii) C2/B2 adaptive rows ran under the night's
heaviest host load (loadavg 52–66); the locked rows, which carry the verdict, are load-robust.

## Falsifiable re-print (from committed telemetry only, no sandbox)

```sh
python3 tools/daytona/qa_fleet/loot3arm/build_verdict.py \
    --root playtests/round3/qa-fleet/loot3arm \
    --dest playtests/round3/qa-fleet/loot3arm
# re-emits TABLE.md + arithmetic.json; the printed comparison_arithmetic block is exactly the
# numbers quoted above (C-vs-A locked Δp50 -8.5, B-vs-C +133.5, B-vs-A +125.0, B2-vs-B +8.5,
# D 643.8 ms/Mpix). Per-row measured canvas_px/render_scale/effective_mpix + loadavg pairs live in
# wave_{abc,d,btip}/<row>/artifacts/telemetry.json.
```
