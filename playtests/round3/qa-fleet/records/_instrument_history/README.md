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

## The other superseded set: wave 2's cloud Defias legs (and three more legs of the same wave)

These legs **did** produce artifacts, and then I destroyed them. The precise record, from the
surviving runner console (`wave2_cloud_legs_console.log.txt` — renamed per the committable-extension
convention, `.log` being untracked by design; it is an excerpt of
`/tmp/opencode/qa3rec/wave2.err`, kept here because `/tmp` does not outlive the machine):

| sandbox | build served | bundle served | lifetime | what the runner downloaded | mp4 |
|---|---|---|---|---|---|
| `qa3-rec-main-defias` | `0bb2929` | `index-BDOB9wiO.js` | 51.5 s (ledger: 23:55:42Z→23:56:32Z) | `telemetry.json`, `audio/defias.webm`, `beat_defias.json` (103,623 B) | none |
| `qa3-rec-maintip-defias` | `16bbb15` | `index-3vkoKcq8.js` | 48.1 s (ledger: 23:56:24Z→23:57:11Z) | `telemetry.json` (111,478 B), `audio/defias.webm`, `beat_defias.json` | none |
| `qa3-rec-mainfix-defias` | `fe021b4` | `index-D8m7LIZA.js` | 53.4 s (ledger: 23:56:21Z→23:57:14Z) | `telemetry.json` (118,491 B), `audio/defias.webm` (266,729 B), `beat_defias.json` (110,183 B) | none |
| `qa3-rec-atmo-after` (`water`), `qa3-rec-mine-after` (`mine`), `qa3-rec-interior-after` (`interior`) | `fc1326a` / `746313f` / `29a638a` | `index-EUcXb0tG.js` / `index-mQwOTo9i.js` / `index-CM_WzlW-.js` | — | same shape | none |

Every leg of that wave failed at one stage, with one surviving message:
`"no crf produced an mp4 under the size cap"` and `"attempts": null` — see
`wave2_cloud_legs_errors.txt`, extracted from the runner's own JSON lines. The `served_assert` side
was fine on all of them (each bundle matches its build), so the rows died on the instrument's
ffmpeg invocation, not on the game: `-itsoffset`/`-i` sat **after** the output options, so ffmpeg
read `-pix_fmt`/`-movflags` as belonging to the audio file and rejected both inputs. The detailed
stderr died with that runner — `attempts` was not being recorded at that rev — which is exactly why
d3bed12 made every encode attempt carry ffmpeg's last four lines instead of a wrapper sentence.

**My error, stated plainly:** I later ran `rm -rf playtests/round3/qa-fleet/records/*` to clear the
wave for a re-shoot, and that deleted the only copies of those `telemetry.json` and `beat_defias.json`
files — including the cloud record of the position-window census. So the honest statement is not
"those legs left no artifacts"; it is "those legs left artifacts and I removed them while clearing a
wave, which is the same mistake the coordinator asked me not to make." The reproducible re-film above
is what stands in their place. The remedy is now in the tooling: `collect_legs.sh` moves a failed
leg's artifacts into `_instrument_history/` instead of the wave directory, and the wave clear is a
`git clean` on tracked output only.

