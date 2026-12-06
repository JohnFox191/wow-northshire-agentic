# `_instrument_history/` — superseded capture instruments, kept on purpose

Nothing in here is evidence about the game. Every file is evidence about **the measuring code**,
and it is kept because a retired instrument that leaves no trace teaches the next beat-writer
nothing. This is the answer to "why was the earlier Defias census inadmissible", written so nobody
has to re-derive it.

## `defias_census_v1_b846ad2_on_fixed_16bbb15.telemetry.json`

| | |
|---|---|
| Instrument | `rec_capture.cjs` at **b846ad2** — the last rev that attributed red pixels by **position only** |
| Build it measured | **16bbb15** — the build where the double-headwear bug is **fixed** |
| Verdict it produced | `double_headwear_in_any_sample: true`, `double_headwear_in_every_sample: true` (15/15 samples) |
| Its numbers | `bandana_vertexes_whole_body` 288, `bandana_vertexes_head_window` 288, `bandana_vertexes_crown_band` 126, `hood_child_present` true ×15 |
| Verdict the same build gets from the current instrument (d3bed12+) | `double_headwear_in_any_sample: false`, body red **0**, positive control **744**, hood red 288 quoted as context |

**Why position-only attribution has to lie.** The Forma hood (`gear_bandana`, mounted by
`CharacterGear.ts:73`) is authored from the *same* red as the procedural bandana:
`docs/references/forma/src/defias_bandana_hood.forma` declares `RED = (0.659, 0.196, 0.196)`, which
is `0xa83232` — the exact hex `Enemy.ts:135` gives the bandana. A census that asks "is there
bandana-coloured geometry in the head window?" cannot distinguish the two, because the merged
body+gear geometry answers "yes" for a reason that has nothing to do with the bug. On a build where
the fix deleted the bandana option, the hood alone contributes 288 red vertexes at the head and 126
in the crown band, so the instrument reports the defect as still present. Counting red anywhere
near the head measures the **hood**; it does not measure the **bandana**.

**What fixed it** (both are properties of the measurement, not of the game):

1. **Ancestry attribution** — the rig's meshes are split by parent chain: anything under a named
   gear/hood/cowl group is mounted gear, everything else is the rig's own merged body. The verdict
   reads the body only. Body red on 16bbb15 is **0** per sample (0 per expected shade triple)
   against **108** on 0bb2929 (36 per box × 3 shades, matching `Human.ts:145-147`).
2. **A positive control** — `positive_control_body_vertexes_in_head_window` counts *every* body
   vertex in the head window whatever its colour (744 on the fixed rig, 852 on the broken one),
   next to the body's top-10 colour histogram (skin `#b15a22`, hair `#1a0b04`, eyes `#030304`).
   A large control with zero red means "fixed"; a zero control would mean "the probe reached
   nothing". Without it, the correct answer and a broken probe are the same number.

**Reproduce the lie in about a minute (local, not a cloud row):**

```bash
git show b846ad2:tools/daytona/qa_fleet/records/rec_capture.cjs > /tmp/rec_census_v1.cjs
# serve the 16bbb15 dist on :4613 (see tools/daytona/qa_fleet/records/smoke_local.sh)
REC_BEATS=defias REC_DRIVER_SHA=b846ad2-superseded \
  node /tmp/rec_census_v1.cjs http://127.0.0.1:4613/ /tmp/qa3superseded
```

**Honest limits of this artifact.** It was filmed on the B300 host, not in a Daytona sandbox, so it
is **not** an admissible row under the lane's admissibility rule and does not appear in
`INDEX.md`'s Videos table. Its `verify` block is empty — that rev's encode did not complete for
this beat, and the telemetry alone is the point. Its game-side facts are still checkable: the
served bundle was the 16bbb15 dist (`index-3vkoKcq8.js`), which is also what `INDEX.md`'s tip row
for the pair cites.

## The other superseded set: wave 2's cloud Defias legs

The two Daytona legs filmed with this instrument (`main-defias`, `mainfix-defias`) produced **no
artifacts at all** — every leg of that wave died in the encode stage (the `-itsoffset`/`-i` options
sat after the output options, so ffmpeg read `-pix_fmt`/`-movflags` as belonging to the audio file
and rejected both inputs; fixed in d3bed12). Their local `results.json` was deleted when the wave
was cleared, so the surviving record of those rows is the shared fleet ledger on
`qa-review-daytona-fleet`, not this directory. They are excluded from `INDEX.md`, and this file is
the reason, stated with numbers.
