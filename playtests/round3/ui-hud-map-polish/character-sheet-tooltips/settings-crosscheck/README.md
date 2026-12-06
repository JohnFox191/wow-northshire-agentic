# settings.ts volume one-liners — a WITHDRAWN patch, and an independent cross-check of the fix that actually shipped

**Status: nothing in `src/` from this folder is committed. The patch was withdrawn and never pushed.**
What is worth keeping here is the *instrument* and three arms of numbers measured with it, because they
independently confirm what the file's own seat shipped at `37fc79d` / `12c4550`.

## How a lane touched a file it does not own (the honest version)

The round's ledger carries `msg_978c77a3c8b8` — *"Two one-liners on your surface (fader re-read, stale
'pending' text) — audio lane proved both"* — and `msg_144160e6726f` — *"the two settings.ts one-liners are
still not in main — lane fixes them or I delegate"*. **Both of those are addressed to
`term_7f3af1b6-…`, the `settings-escape-menu` seat that owns `src/ui/settings.ts`.** My own dispatch
(`ctx_b5e470d83134`) has exactly one message in its mail — my `worker_done` (`msg_ee6233c9343e`). I read
broadcast traffic as an offer addressed to me, branched `origin/main` at `b757ca8`, and wrote a fix.
By the time the evidence below was complete, that file's owner had already shipped a **deeper** version and
the lane was CLOSED at `12c4550`, which is an ancestor of `origin/main`. A second patch to the same three
functions from a seat that does not own the file would have reverted their decisions, so it is dropped.

## The three arms, one instrument, no shared assumptions

`drive_settings_reread.cjs` (this folder) is 16 rows. Every arm serves its **own** `dist/` and refuses to
measure until the served HTML names that bundle; every "it works" row is checked against an **independent**
read of the engine (`__AUDIO_LANE__().levels.master` for the player's intent, `__WOW_DEBUG__.audio().gains.master`
for the scaled node gain), never against the panel's own claim. Menu open/closed is never assumed: the
driver presses Escape, verifies, and retries (`settleMenu`), because at loadavg ~45 a single key press
really does get swallowed and a driver that assumes it landed measures the wrong window. Where a row's
premise does not hold, the row is **UNMEASURABLE**, not red and not green.

| arm | bundle | result | what the non-green rows are |
|---|---|---|---|
| `b757ca8` (pre-fix baseline, `before/`, `before_evidence.json`) | `index-ChkfoU8L.js` | **13 PASS / 2 FAIL / 1 UNMEASURABLE** | FAIL *opening Esc shows the level the engine holds* — fader printed **77** while the engine held **0.85**; FAIL *the Esc fader follows a level moved on the OTHER surface* — chip moved the engine to **0.79**, Esc still read **71**. UNMEASURABLE: the 1 %-step row, because on this build one arrow is a ~9 % jump (Δgain 0.081 ≥ 0.01) — itself a symptom of the mis-seed, not a broken premise. |
| my withdrawn patch (`after/`, `after_evidence.json`) | `index-B704Yfi7.js` | **16 PASS / 0 FAIL / 0 UNMEASURABLE** | none. Run twice identically; the baseline was also run twice with an identical 13/2/1. |
| `origin/main` tip `81c62f6`, which carries the owner's `12c4550` (`main_crosscheck/`) | `index-DukGCww_.js` | **15 PASS / 1 FAIL / 0 UNMEASURABLE** | the single FAIL is **by design and not a regression** — see below. |

The fix-rows go **red → green on the owner's tree with the same numbers as mine**: opens at `85` for an
engine holding `0.85`, and follows the chip to `79`. That is the cross-check: an instrument built by a
different seat, on a fresh bundle, confirms their fix rather than restating it.

### The one FAIL on main is a wording decision, quoted from their own code

`drive_settings_reread.cjs` asserts that a freshly loaded window which has not emitted yet still says
"pending" — *my* patch preserved that honesty sentence verbatim. `src/ui/settings.ts` on main replaced it
on purpose (lines 562–571):

> `// (the audio lane: 10/10 of this window's emits moved the master gain). The two `ui.volume` live rows
> above already carry the measurement; the label only accuses the ENGINE when an emit actually went
> un-applied, which is a claim this function can see.`
> `const unapplied = !!emitted && !appliedToEngine;`
> `volLabel.textContent = unapplied ? 'Master Volume (engine did not apply it)' : 'Master Volume';`

Their position — do not advertise a defect you have not observed — is defensible and it is theirs to hold;
`volumeIsApplied()` still returns `false` before any emit. This row is therefore a **philosophy difference
between two seats**, recorded so nobody files it as a defect. It is also the concrete reason my patch must
not be merged: it would silently restore the old wording.

## The arithmetic that makes the old detector unwinnable (measured, not argued)

The engine scales: `gains.master = MASTER_BASE (0.9) × level` (`src/audio/AudioEngine.ts:9`). So a **1 %**
step moves the master gain by **0.009** — *under the old change detector's own 0.01 threshold*. The driver
reads the gain on both sides of one arrow press: `0.711 → 0.702`, Δ `0.009000000000000008`, and the label
must read applied anyway. On both fixed arms that row is green; on the pre-fix build the premise cannot be
reached. This is exactly the audio lane's complaint (`playtests/round3/audio-soundscape/LANE_REPORT.md`:
*"'audio bus pending' on a control that demonstrably moves the master gain"*), and it is why both seats
landed on the same cure: compare **intent against intent** through `AudioEngine.getLevels()`, keeping
gain-movement only as the fallback.

## Their instrument, unmodified

`tools/audio_two_surface.cjs` (the audio lane's own probe) was run as-is against three served trees; the
discriminating field is `B_theirSliderStillShows` — what the Esc fader still displays after the *chip*
moved the engine:

| arm | `escSliderInitialValue` | `B_theirSliderStillShows` vs engine | verdict |
|---|---|---|---|
| `b757ca8` (`before/probe_two_surface_output.json`) | **77** while the engine held 0.85 | **67** while the engine held 0.75 | both defects visible in their raw numbers |
| withdrawn patch (`after/probe_two_surface_output.json`) | 85 | **83** = the engine's own 0.83 | in sync |
| `origin/main` `81c62f6` (`main_crosscheck/probe_two_surface_output.json`) | **85** for an engine at 0.85 | **83** = the engine's own 0.83 | in sync, `[two-surface] PASS`, 0 errors — the shipped fix behaves exactly as my withdrawn one did |

Their probe now also carries `escLabelAtFirstPaint` and a fifth frame
(`two_surface_05_esc_rereads_chip_level.png`) — the owner and the audio lane closed this loop together.

## What main has that my patch did not (why dropping mine is the right call)

1. the same intent-vs-intent primary test, with identical measured behaviour;
2. a `value !== pct` guard on the re-read, so a re-read can never fight a drag in a browser where a range
   input does not take focus on mousedown — my version wrote the value unconditionally;
3. a **second cause I never found**: the window's `.panel` positioning, isolated by a 5-leg
   `gameplay_smoke` ablation (`bdcab80`, leg `a33e876`) — that is the deeper diagnosis the closeout refers
   to, and no amount of my driver would have surfaced it;
4. ownership. `settings.ts` names its owner in its own header, and the round's rule is that the seat owns
   the file.

## Kept for completeness, not as evidence for anything

`smoke/mine_leg.txt` and `smoke/baseline_leg.txt` are one shared-`gameplay_smoke` leg each for the withdrawn
patch and its baseline (both **91/91 admissible, 1 UNMEASURABLE, 0 console errors**). They show the patch
was safe; they are irrelevant now, and the record keeps them rather than curating them out.

## Re-running

```bash
# pre-fix baseline (b757ca8 tree) or main tip, from any worktree:
node playtests/round3/ui-hud-map-polish/character-sheet-tooltips/settings-crosscheck/drive_settings_reread.cjs <tree-root> <free-port>
# their probe, unmodified, needs to run from the tree it is measuring:
cd <tree-root> && node tools/audio_two_surface.cjs http://127.0.0.1:<port>/ <artifact-dir>
```
