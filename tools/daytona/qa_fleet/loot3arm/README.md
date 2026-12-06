# loot3arm sub-lane (`fps-loot3arm`, task_8cfbdb41cd1e, lane qa-review-daytona-fleet)

One question, six interleaved rows + one quarter-pixel calibration row:

> Does `fix-loot-quests-mine` cost fps at the Abbey, and if so is the cost the
> loot pick-code or the **mine merge** (walkability geo +1.7k tris, warm albedo,
> **FOUR PointLights**)?

three.js sizes a material's light loop by lights in the **SCENE**, not lights on
camera — so the mine's four PointLights can cost the Abbey even when the camera
never looks at the mine. `B − C` isolates exactly that merge.

## Arms (owner-stamped — do not substitute; dists are PREBUILT, never rebuilt here)

| arm | ref | sha | served bundle | dist source |
|---|---|---|---|---|
| A | `origin/main` **pinned baseline** (not the moving tip) | `abd1a97` | `index-DYiXqbE8.js` | `/tmp/opencode/main-abd1a97/dist` |
| B | `origin/fix-loot-quests-mine` | `322ca15` | `index-B7dE2HY1.js` | `…/fix-loot-quests-mine/dist` |
| C | A + the two loot cherry-picks | `854f6bd` | `index-CAhm_fOK.js` | `/tmp/opencode/fpsarm-lootonly/dist` |
| D | B's dist at `?tier=minimal&scale=0.2` (~0.04 Mpix) | `322ca15` | `index-B7dE2HY1.js` | single row, never blended |

Row order **A,B,C,A,B,C** (2 interleaved rounds) so a time-of-day drift on the
shared box cannot correlate with one arm; then **D** alone.

**Provenance note:** arm B's worktree HEAD drifted past `322ca15` (the owner kept
committing), but `git diff 322ca15..HEAD -- src public index.html` is **empty** —
only `tools/*.cjs` changed — so the prebuilt dist (bundle `index-B7dE2HY1.js`,
built 00:03:29, right after the 00:03:07 commit) IS the stamped `322ca15`
artifact, and `served_assert` proves every row served that exact bundle.

## Files

| file | what |
|---|---|
| `abbey_fps_loot3.cjs` | a faithful **copy** of the shared `../abbey_fps/abbey_fps.cjs` (owned by fleet-abbey-fps — the lane rule is request-by-mail, not edit) + TWO additive, `[loot3arm]`-marked deltas: an in-sandbox `/proc/loadavg` **pair** per row, and one gated quarter-pixel phase (`AB_QUARTER=1`) for arm D. The A/B/C measurement path is byte-identical to the 54-row protocol, so those rows stay comparable. |
| `matrix_abc.json` / `matrix_d.json` | the `fleet.py` matrices (A,B,C,A,B,C / D). |
| `run_wave.sh` | detached runner wrapper (rule 16: the host SIGKILLed plain foreground runners; this one is `setsid`+`nohup`). |
| `build_verdict.py` | **falsifiable re-print command**: recomputes the row table + both attribution verdicts from committed telemetry only. |

## Reproduce

```sh
# rows live in playtests/round3/qa-fleet/loot3arm/wave_{abc,d}/
python3 tools/daytona/qa_fleet/loot3arm/build_verdict.py \
    --root playtests/round3/qa-fleet/loot3arm \
    --dest playtests/round3/qa-fleet/loot3arm   # re-emits TABLE.md + arithmetic.json
```

## Measurement rails (Director binding, implemented in the scenario + builder)

* Three MEASURED pixel fields — `canvas_px`, `render_scale`, `effective_mpix` —
  from the page's own QPROBE in **every phase of every row including D**. Every
  subtraction is in measured pixels; a clamped row is UNMEASURABLE-for-subtraction.
* D is `?tier=minimal&scale=0.2`, which sets `forceScale` AND `tierLock` (src/core/Game.ts)
  so the adaptive governor cannot clamp it; the measured Mpix is verified to
  0.04 ± 0.01 anyway and the row self-files UNMEASURABLE if the clamp bites.
* D calibrates **B only** and convicts nothing; the verdict-bearing comparison is
  **C vs A**. `VERDICT.md` prints the pixel-bound quotient in ms/Mpix against the
  instrument's measured ~737 ms/Mpix, and the locked-full pair (equal 0.92 Mpix by
  construction) turns any p50 gap there into non-pixel cost — the light-loop signature.
