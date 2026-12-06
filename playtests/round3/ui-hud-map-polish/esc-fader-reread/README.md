# Esc Options fader: reads the engine's level, and stopped accusing a working bus

Two player-visible defects on the Options window's Audio page, both reported by the audio lane with
proof (`tools/audio_two_surface.cjs`), both on this lane's surface (`src/ui/settings.ts`). Fixed on
branch `ui-esc-fader-reread`, which also carries this lane's orphaned-evidence repairs so one merge
takes both.

## What the player saw

| moment | before | after |
| --- | --- | --- |
| Open Options → Audio with the engine at level **0.85** | fader printed **77** | fader prints **85** |
| Move the level to 0.59 on the audio **chip**, re-open Options | fader still printed **67** | fader prints **59** |
| The label above the fader, before the player touches anything | `Master Volume (audio bus pending)` | `Master Volume` |
| The live verdict row | `applied by the audio engine` (only after a change happened to move) | same row, now judged directly |

## The two mechanisms — and the diagnosis was slightly off, which mattered

The report said "the fader does not RE-READ the engine on open". Half right, and the wrong half to
fix on its own: there were **two** independent causes, and the probe rows separate them.

1. **A units lie on first paint.** The seed read `debugState().gains.master`, which the engine sets
   to `MASTER_BASE * level` with `MASTER_BASE = 0.9` (`src/audio/AudioEngine.ts:126`). So the print
   was 0.9× the player's value: level 0.85 → gain 0.765 → **"77"**. A re-read of the same wrong
   quantity would not have fixed it.
2. **A latch after the first emit.** The seed was guarded by `!emitted`, so once this window had
   emitted anything (i.e. after the player touched its own fader once) the seed never ran again and
   the fader froze at the last value typed here. That is the 67: it was section A's drag value, kept
   through a chip move to 0.75 and later to 0.59.

Fix: read `RT.audio.getLevels().master` — the same authoritative read the audio lane's own chip uses
(`src/audio/AudioOptions.ts:66`, including its `value !== pct` guard, which is what lets a re-read
coexist with a drag in progress) — and drop the latch. The emit path reads the slider *literally*
during `input`, because a pointer drag does not reliably focus a range input and deferring to the
engine mid-drag would silently discard the gesture.

The label no longer prints a verdict it has not earned: `pending` was shown before any emit existed,
on a bus the audio lane measured as working (10/10 emits moved the master gain). It now says
`Master Volume`, and reserves `Master Volume (engine did not apply it)` for the case this file can
actually see — an emit the engine did not take. `volumeIsApplied()` likewise checks the level the
engine now holds against the level it was sent, with the gain-movement change-detector demoted to a
fallback: a change detector false-negatives on a no-op, which is how a working control sat labelled
`pending` for a whole session.

## How this was measured, and the mislabelled artifact that had to be deleted

The control (`before_after_fader.sh`, committed here) swaps ONE source file and re-measures. Its
first version used `git stash push` / `git stash pop`, and it failed twice, in two different ways:

1. `git stash` is **repository-global, not per-worktree**. While this control ran, another lane's
   stash (`fix-loot-quests-mine`) sat one slot below mine in the same repo. A pop here could have
   restored that lane's work-in-progress into this tree.
2. The file was edited while the control ran, so the pop refused to overwrite it — and the script
   **carried on**, rebuilt from the pre-fix source, and ran the probe under the label `after-fix`.
   The numbers were real; the label was a lie. Those artifacts were deleted, not quietly kept.

So the shipped control uses no stash at all (copies the one file aside, restores it, `cmp`s it back),
takes the pre-fix source from a **revision** (`BASE_REV`, default `dc1babf`) rather than from a
reflog, and pins every label to a bundle: `run_two_surface.sh <label> EXPECT=index-XXXX.js` refuses
to measure unless `dist` holds exactly that bundle, and the after phase re-builds and requires the
**same bundle name** as the fixed build before it will call anything `after-fix`. A label is worth
only what its bundle proves.

Run it yourself: `bash playtests/round3/ui-hud-map-polish/esc-fader-reread/before_after_fader.sh`
prints `PHASE fixed … bundle=…`, `PHASE pre-fix … bundle=…`, `PHASE restored … (equals the fixed
build — restore proven)`, then the two probe verdicts (`FAIL` expected before, `PASS` after).

## Measured, both directions — same probe, same worktree, only `settings.ts` swapped

`bash playtests/round3/ui-hud-map-polish/esc-fader-reread/before_after_fader.sh` runs the control (stash `settings.ts` → rebuild greybox →
probe → pop → rebuild), then `bash playtests/round3/ui-hud-map-polish/esc-fader-reread/run_two_surface.sh after-fix` runs the fixed build.
Both assert served bundle == built bundle before measuring, on a bind-probed free port, killed by
exact PID, load-stamped.

| phase | bundle | first paint | after chip move to 0.59 | label at first paint | verdict |
| --- | --- | --- | --- | --- | --- |
| `before-fix` | `index-DhK_kbZg.js` | **77** vs level 0.85 → RED | **67** vs 0.59 → RED | `(audio bus pending)` → RED | `[two-surface] FAIL` |
| `after-fix` | `index-DblEIrW4.js` | **85** vs 0.85 → ok | **75** vs 0.75 → ok | `Master Volume` → ok | `[two-surface] PASS` |

The audio lane's own rows (`A_theirsToFader`, `B_mineToBus`, `C_muteFromEsc`, the RMS samples) were
**green in both phases** — so the three REDs above are specific to the new assertions and not
host-load noise, which is the distinction the register rule demands.

## Rows added to the audio lane's probe

`tools/audio_two_surface.cjs` (extending it on the Director's instruction; sections A-D are the
audio lane's and are untouched):

| row | what it refuses to accept |
| --- | --- |
| `E0_firstPaintShowsEngineLevel` | the fader's first print differing from `getLevels().master` by more than 1 % |
| `E0_labelBeforeAnyEmit` | the label accusing the bus before a single emit has happened |
| `E_sliderReadsEngineOnOpen` | after a chip move, a re-opened window whose fader is >1 % off the engine |
| `E_labelNotStale` | `pending` / `untested` / `did not apply` wording while the bus measurably works |
| `E_closeWorked` / `E_reopenWorked` | a run that adjudicates without having actually closed and re-opened |

Two hardening notes, because the first version of section E taught me something the register rule
already says. It let an `elementHandle.click()` time out and the driver prints **nothing** on its
fatal path, so a whole run produced zero rows — section E is now wrapped so an unexpected result is
a row that says why. And it pressed `Escape` while the chip's slider held focus, where the game's key
handler correctly yields to a form control; E blurs first and then *asserts* the close and the reopen
instead of assuming them. Also note `E_labelNotStale` alone would have passed on the broken build —
the stale label only exists at first paint, which is why `E0_labelBeforeAnyEmit` reads inside section
A before anything can emit.

## Artifacts

| file | what it is |
| --- | --- |
| `before-fix/before-fix.json` | the pre-fix run: the three REDs with their numbers, plus the audio lane's green rows |
| `after-fix/after-fix.json` | the fixed run: all rows ok, `pass: true`, 0 console errors |
| `before-fix/two_surface_0*.png` | the pre-fix frames (01 = fader at 77, 05 = re-open still stale) |
| `after-fix/two_surface_0*.png` | the same moments fixed |
| `../../../tools/audio_two_surface.cjs` | the driver, extended |
| `../../../tools/ui_lane_evidence.cjs` | the lane's own 18-row suite, re-run against this build |

## Falsifiables

```
npx tsc --noEmit                                   # silent
PORT=<free> node tools/ui_lane_evidence.cjs playtests/round3/ui-hud-map-polish/final
    # SUMMARY bundle=... PASS=18 FAIL=0 UNMEASURABLE=0 of 18   (no regression from this change)
PORT=<free> node tools/audio_two_surface.cjs http://127.0.0.1:<free>/ playtests/round3/ui-hud-map-polish/esc-fader-reread/after
    # [two-surface] PASS, exit 0
python3 tools/qa/cited_evidence_sweep.py playtests/round3/ui-hud-map-polish     # exit 0
```

Both JSON artifacts are the probe's own stdout, so the trailing `[two-surface] PASS` line makes them
`json.load`-hostile on purpose: read them with `json.JSONDecoder().raw_decode(open(p).read())[0]`,
which is also how the numbers in the table above were taken.
