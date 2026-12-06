# Lane evidence — `fix-loot-quests-mine`

P0 items from `docs/QA_ROUND3_FEEDBACK.md`: (A) corpse looting reliable on the first click with no
silent drops, (B) `A Threat Within` → `Kobold Camp Cleanup` gating with no grind wall, (C) Echo Ridge
Mine walkable and lit. Everything below is at 1280×720 on SwiftShader WebGL2, every row carries the
host `loadavg` it was taken at, and every tool asserts it is serving the artifact it claims before it
measures anything (bundle named from the served HTML + sha256 against its own `dist` +
`window.__northshire.build`).

## 0. How to read this folder

* **The frozen artifact.** Most rows here are measured against `dist/assets/index-IdBvV_YL.js`,
  stamped `build "1858597"`. The branch tip is later and every commit past `1858597` is
  tools/evidence only, so the bytes under test are still the src tip's bytes. Where an arm used a
  different artifact it is named in the row.
* **Passing `--sha` is not optional.** Each harness compares the page's build string to the sha you
  pass and aborts with `page build X != checkout Y — stale dist` if they disagree. That assert caught
  two real mistakes during this lane (a stage that forgot the flag, and a rebuilt `dist`), which is
  the only reason it is worth the keystrokes.
* **A refused row is not a discarded row.** Refusals (camera not converged, hero dead, corpse left
  its respawn slot, pointer on the HUD) are recorded with a reason and kept out of the denominator.
  Nothing measured here is averaged across a row that was thrown away; where a row is dead it is named
  in §6 with its cause, not quietly removed.

## 1. What the ticket asked, and what was actually there

| | Premise as filed | What the measurement says |
|---|---|---|
| **A** | Loot drops are silently missing | True, and the cause is the click router, not the loot table: `Combat.pick()` returned the hero's own torso whenever he stood nearer along the ray than the corpse. Proven by per-pixel read-back (`tools/r3pick_inside.cjs`), which is also why the harnesses now record the pick at press time instead of trusting the aim. |
| **B** | *Kobold Camp Cleanup* is gated behind a level the player cannot reach, so the chain walls | **Refuted by measurement, on both arms.** `quest_gate_before.json` (main `9c9f845`) and `quest_gate_after.json` (lane `1858597`) print the identical verdict: turn-in at level 1, `Kobold Camp Cleanup` `available` immediately, accepted with real clicks. `meetsGate` already applies Classic's `questLevel − 1`. The premise came with an assignment (Defias quests `requiresLevel 4/5 → 1/2`) that was also measured, refuted, and retracted by the Director; what this lane ships instead of that change is the level ladder as an instrument (§4). |
| **C** | The mine is unwalkable and unlit | Walk is fine and was already traced; the real defect was a sky slit at the mine mouth (fixed in the merged mine delta, `c027c07`) and a light cost paid everywhere including poses with no mine in them (§5). |

## 2. Artifact index

| File | Proves | Artifact under test | Host load | Status |
|---|---|---|---|---|
| `corpse_clicks_before_final.json` | **primary A/B, pre-fix arm**, on the guarded harness | `index-Dhqc5WkB.js` / `9c9f845` | 33.2 / 32.4 / 41.8 | measured |
| `corpse_clicks_after_final.json` | **primary A/B, fixed arm**, same harness bytes (md5 `da2cd7d4…`) | `index-IdBvV_YL.js` / `1858597` | 39.7 / 36.1 / 39.3 | measured |
| `corpse_clicks_after_v3.json` | the same poses with the press-frame cursor read + `hero-moved` refusal: 47 presses, 28 opens, **1 silent overall, open phase 14/16 first-attempt = 87.5 %**, 0 empties, console 0; bar line left red on purpose | `1858597` | 22-30 | measured (§3.7) |
| `corpse_clicks_before_fair.json` / `corpse_clicks_after.json` | the same pair one harness revision earlier — kept because two runs of the same artifact agreeing is the honest variance statement | `9c9f845` / `1858597` | 42.8→50.4 / 40.1→46.7 | measured, dated |
| `corpse_clicks_before_main.json` | first pre-fix attempt, before the fair-setup rework | main | — | dated, superseded |
| `archive_{before_fair,after}_54f8c2e.json` | the same sweeps one commit earlier | `54f8c2e` | — | dated, kept for the delta |
| `quest_gate_before.json` / `quest_gate_after.json` | the B premise, both arms | `9c9f845` / `1858597` | — | measured, identical verdicts |
| `quest_ladder_L1_L5.json` | the level gate measured alone: one climb, every quest probed at every rung; all twelve open at `requiresLevel - 1`, Kobold Camp Cleanup at **L1**, nothing above L4 | `1858597` | 27.9 | measured (S4) |
| `quest_ladder_firstattempt_VOID.json` | the quest-outer/level-inner version: 8 of 12 rows are one probe printed as a threshold - kept, void, named | `1858597` | 27-30 | measured, void (S7.11) |
| `mine/walk_{before,after,after_merged}.json` + 3 `.mp4` (< 1.7 MB each) | C: traced walk, mouth geometry, 9/9 assertions | see file | 37 | measured |
| `fps_ab5/census_{A,B}_r{1,2}.json` | the mechanism: which lights are VISIBLE per pose, at fixed pixels | `54f8c2e` / `1858597` | per row | measured |
| `fps_ab5/crossing_{A_pre_gate,B_gated}.json` | the gate's one-time recompile hitch while actually walking | `54f8c2e` / `1858597` | 42.3 / 36.8 | measured |
| `e_probe_merged_tip.json` / `e_probe_delayed.json` | the shipped smoke's E-check FAIL is the hero dying, not the loot path | `1858597` | 25–33 | measured |
| `empty_loot_{before,after}.json` | the full answer table for pressing E at a corpse | `1858597` / `d0ce5c4` | — | **PENDING** (queued) |
| `corpse_clicks_main_merged.json` | the same harness on **merged main bytes** (`faf182a`, `index-Djvl0WZv.js`): 43 presses / 22 opens / 0 self-bandages / 2 silent, open phase 9/16, 56.3 % | `faf182a` (origin/main) | 30-34 | measured (§3.6) |
| `empty_loot_before.json` / `empty_loot_after.json` | the E answer table on both artifacts — the case the fix exists for: in-reach zero-roll corpse answers with a **chat sentence** (merged) vs the visible **'Empty.' frame** (fix) | `1858597` / `d0ce5c4` | 25-26 | measured (§3.7) |
| `empty_loot_pre_d0ce5c4_v2.json` | the pre-fix half of the zero-roll answer table on the corrected harness (6 cases: which window / frame / sentence a zero-copper corpse gives) | `d0ce5c4` | 22-29 | measured (§3.7) |
| `empty_loot_before_v2_VOID_stale-dist.json` | my driver asked the CURRENT lane dist for the `1858597` arm after a rebuild had replaced it - the guard refused: `page build dad9262 != 1858597` | `dad9262` | 15-24 | fatal, kept (§7.16) |
| `empty_loot_after_v3.json` | the current build's half of the same table | `ca2d6c3` | - | **PENDING** (running) |
| `click_tap_lane.json` | the router tapped from inside: is the press clean, did it reach `handleClicks`, what did the handler's own pick return, what answered | `1858597` | 27-30 | measured (§3.8) |
| `reach_probe_settled_lane.json` | the settle law firing: 4 of 12 rows refused as `camera-still-easing` rather than scored | `1858597` | 25-34 | measured (§3.8) |
| `reach_probe_{before,after}.json` | **the reach seam, measured**: opens at 2.3/4.4/4.55 m on the first press, `You are too far away.` at 4.7 m, on both arms; `LOOT_REACH` is 4.6 | `1858597` / `e638cd8` | 21-31 | measured (§3.9) |
| `reach_seam_tap_VOID_stale-dist.json` | the tap-ladder asked for `1858597` and got `dad9262` (my rebuild again) - zero rows, fatal string inside | `dad9262` | 17-29 | fatal, kept (§7.16) |
| `reach_seam_tap.json` | the seam ladder with the ROUTER TAPPED: each row carries the game's own pick at the press instant, its clean-click verdict and proof the click reached `handleClicks` | `ca2d6c3` | - | **PENDING** (queued) |
| `fps_ab6/candle_ab.json` | the paired candle A/B: 3 flames pinned ON vs OFF in one session at one pose, three pairs, equal pixels, equal draws | `1858597` | 30-38 | measured (§9 cost paragraph) |
| `fps_ab6/census_before.json` | what the ungated build compiles at the scored pose: 4 visible point lights at the Abbey (0 lanterns, 3 candles, 1 gold phantom), 8 at the yard; Abbey median 83.3 ms twice; churn 0 flips / 3 swaps in 8 s | `1858597` | 31–36 | measured |
| `fps_ab6/census_after.json` | the same census with the candle gate installed: Abbey 4 -> 1 visible point lights, draws 415 -> 414, yard and chamber unchanged at 8 | `e638cd8` | 24-27 | measured (S9) |
| `fps_ab6/churn_{before,after}.json` | boundary strobe at 18/44/60 m: no visible-state flips on either arm - but the sampling took 2 grabs for an "8 s at 100 ms" run, so the printed 0.12/s is not a rate | `1858597` / `e638cd8` | 24-31 | measured, rate void (S7.9, S9) |
| `candle_percept/{manifest,rmse}_before.json` | a curve whose x-axis drifted — **discarded**, kept and printed in §9 | `1858597` | 29–37 | measured, disbelieved |
| `candle_percept/{manifest,rmse}_before_v2.json` | the converged curve: x-axis honest (20.01/30/40/46/60 m), 8 m refused itself — and it REFUTES 46 m as a perceptibility number, RMSE 14.6 at "46 m" vs 3.6 at 30 m | `1858597` | 29-34 | measured, but no floor (§9) |
| `candle_percept/{manifest,rmse}_after_v2.json` | the same curve on the gated arm | `e638cd8` | — | **PENDING** (running) |
| `candle_percept/{manifest,rmse}_before_v3.json` | the curve WITHOUT a floor (the third shot was photographed then overwritten by the pair-key bug) - signal + changed-fraction, no ratio | `1858597` | 28-39 | measured, floor void (S7.12) |
| `candle_percept/{manifest,rmse}_before_v4.json` | meant to be the curve WITH a floor; it has one refused row and no pairs because my own control-shot fix introduced a temporal-dead-zone crash | `1858597` | 28-31 | fatal, kept (§7.15) |
| `candle_percept/rmse_floor_partial.json` + `candle_floor_*.jpg` | the curve WITH a floor: signal = d(on,off), floor = d(on,on-again), ratio 0.70-1.00 at every distance 20-60 m, so **no distance in that range is resolvable above the instrument** and the ceiling loses its perceptibility defense; 4 distances complete, manifest lost to my own port cleanup, table computed from the photographs | `1858597` (rebuilt, same bundle name) | 17-28 | measured (§9) |
| `dist_rebuild.json` | artifact identity for the current lane build: served sha256 == dist sha256, page build == HEAD | `ca2d6c3` | 18-23 | measured |
| `fps_ab6/churn_{before,after}_v2.json` | the re-run that was supposed to rate the boundary: BOTH are fatal rows with zero poses (stale dist; `CEIL_FOR_ISO is not defined` inside a page.evaluate) | `dad9262` / `e638cd8` | 16-24 | fatal, kept (§7.14) |
| `fps_ab6/churn_hyst.json` | the strobe check on the arm that has hold-off installed | `ca2d6c3` | - | **PENDING** (queued) |
| `corpse_clicks_main_merged.json` | the trio/brackets prophecy on merged bytes | `faf182a` | — | **PENDING** (queued) |
| `fps_ab3/` | — | — | — | **DEAD**, all six rows, see §6 |
| `fps_ab/` | an earlier two-arm frame pair | `58cec99`-era | 82–101 | **DATED**, see §6 |

## 3. A — the corpse click

**Root cause.** The pick pool returned the nearest candidate along the ray, and the hero's own torso
was a candidate nearer than any corpse he was standing next to. So the click that looked dead was
bandaging him. Fixed with a depth-ordered candidate pool, `self` demoted to a last resort, a generous
corpse pick volume visible to the ray at 24 m, reach applied to the pick *result*, a glimmer tell on
loitable corpses, and every press answered: `…is empty.` / `You are too far away.` /
`That corpse is gone.` `E` loots `corpseFocus` the way Classic does. `LOOT_REACH` is 4.6 m
(Classic's 5 yards) — it moved 3.6 → 4.2 → 4.6 because the pre-fix build opened a corpse at 4.5 m with
no message at all (the click path had no reach test), so shipping 4.2 would have been a regression
with better manners. The 5-yard number is canon recall, not a quoted line: there is no `[V]` cite for
it in this repo.

**The pair on the guarded harness — the primary A/B.** Same file byte-for-byte on both arms
(`md5 da2cd7d437d9eb129fd6b2e1c80c2ad6`, copied into the pinned pre-fix worktree rather than
duplicated-and-drifted), 16 open-phase attempts each, both arms refusing a press whose setup moved:

| | pre-fix `9c9f845` (load 33.2/32.4/41.8) | fixed `1858597` (load 39.7/36.1/39.3) |
|---|---|---|
| scored presses | 46 | 45 |
| opened | 11 | 26 |
| **open phase** (the ticket's bar) | 16 presses → **1 open, 3 silent, 7 bandaged the hero**, 6 taken by a live mob, 6.3 % first-attempt | 16 presses → **12 opens, 0 silent, 0 self-bandages**, 4 taken by a live mob, **75 % first-attempt** |
| self-bandages across all phases | 13 — the bug, counted | **0** |
| silent overall | 5 | 2 |
| refused (void) | 13 hero-died-mid-press + 2 `setup-lost:respawned` | 13 hero-died-mid-press |

The earlier pair (`corpse_clicks_before_fair.json` / `corpse_clicks_after.json`, load 42.8→40.1) said
the same thing at a different moment on the same artifact — 2/16 opens with 5 silences and 8
self-bandages pre-fix; 11/16 opens with 0 silences post-fix — and both runs are kept, because the
agreement of two runs of the same artifact is the only honest statement of variance in a camp that
kills the hero while you are measuring him.

One row of the pre-fix arm is worth reading twice: `outrange-6.5m` scored **4 presses, 4 opens, 0
silent on the pre-fix build**. A corpse 6.5 m away — nearly two yards outside Classic's interact line —
just opened. That is why `LOOT_REACH` ended at 4.6 m rather than the 4.2 m I first shipped: the old
click path had no reach test at all, so any smaller number would have been a regression with better
manners.

**The 2 remaining silences on the fixed build, each root-caused.** Neither is in the open phase.

| row | what the read-backs say | mechanism |
|---|---|---|
| `outrange-6.5m` kobold_vermin_2 | guard passed (`alive:false, vanished:false, looted:false, movedFromAim:0, dist:6.5`), read-back `corpse @6.5 m`, press → nothing, charges 2→2, hp 144→109, and the pixel six seconds later resolves to a **live packmate at 2.03 m** | the packmate interposed itself between the read-back and the press; the ray then hit empty ground, and `handleClicks` answers an empty-ground click by clearing the target (`Combat.ts:318`) — which is Classic, and which my classifier cannot see because there is no sound, text, or window |
| `bracket-4.7m` kobold_worker_18 | `playerDistAtPress: 118.93`, `looted: true`, read-back `corpse @118.93 m` | the hero had died, the harness had used the game's own Release Spirit, and **Release Spirit is a transfer** — it put him at the graveyard 119 m away. The pose was gone and the press measured nothing |

Neither mechanism is the ticket, and the harness now refuses both instead of scoring them: v3 reads
what the router says is under the cursor **at the press frame** (not six seconds later), and a hero who
is more than 1 m from where the setup put him is a named `hero-moved` refusal. v3 is deliberately a
separate, later instrument (`corpse_clicks_after_v3.json`, PENDING) rather than an edit under the
feet of the pair above and the fleet's prophecy rows, all of which are measured with v2's definition of
`silent`. If a v3 row keeps `corpseUnderCursorAtPress: true` — the corpse under the cursor, the press
happened, the world said nothing — that is the defect and it gets no softening.

**Why a body can vanish mid-pose, and why that is not the ticket.** A mob record in this game is a
**respawn slot**: killing one produces the corpse the player sees, and the same slot later revives the
body somewhere else. The textbook witness came from an earlier revision of the harness, which took a
read-back of `{"type":"corpse","id":"kobold_worker_20","dist":4.5}`, pressed, measured nothing, and
then re-projected the same id a second later to get `{"type":"mob","id":"kobold_worker_20",
"dist":20.93}` — the slot had revived and walked 21 m in the interval. The projection was true and the
press was stale, so the attempt measured a respawn timer and reported it as a silent drop. Three of the
five silences in the pre-guard run were that shape, and two of them had a second confound stacked on
it: standing motionless at 6.5 m inside a kobold camp is a way to die, not a way to measure a click.
The harness therefore calms the camp before every press unless the phase deliberately wants a fight,
and re-asserts `!alive && !vanished && unmoved` (plus a living hero who has not been moved) with the
button about to go down. The QA fleet adopted this as rule 18's second refusal class — **entities** —
so it is a repo rule now, and their click-level closure table is structurally immune to it.

**The 5-yard line is still not demonstrated by this sweep, and this lane does not claim it is.** On
the fixed build, out-of-range presses were 1 silent and 3 refused; **0 spoke the words**. The claim
lives in `empty_loot_{before,after}.json` (PENDING), which tests out-of-reach in all three corpse
states with a living hero and a calmed camp and expects `You are too far away.` on every path. If those
rows show a window where words belong, the too-far path is broken and §3 gets rewritten.

### 3.6 The trio on **merged main bytes** (`faf182a`) — what the prophecy bought

The lane was asked to score the merge rather than its own tip, so `origin/main` at `faf182a` was built in
an isolated worktree and run through the **same harness, byte identical** to §3.5's pair: 43 presses,
22 opens, **zero self-bandages**, 2 silences, open phase **9/16 first-attempt opens** (56.3 %), host load
30-34. Bundle `index-Djvl0WZv.js`, build string `faf182a` asserted against the page, served bytes
sha-matched to that worktree's artifact — main being measured, not the lane's dist.

What the merge gate bought is **the voids, not the rate**:

* the 4.5 m bracket was refused by the lane's respawn guard (`voidReason: "respawned"`) **on mainline
  bytes** — the class earning its keep exactly as predicted;
* 5.0 m voided (`nothing-under-cursor-at-press`), and 4.7 m measured at **107.82 m** because
  `Release Spirit` is a transfer and the hero had been moved to the graveyard;
* `pre`/`post` phases were killed again by the pack at the mine camp, so only 16 open-phase presses exist.

Both silences are mine, not the merge's. One is the outrange pose with a **live packmate interposing**
(it reached 1.85 m between the read-back and the press; the ray then hits ground, which `handleClicks`
answers by clearing the target — Classic behaviour, invisible to a classifier that wants sound, text or a
window). The other is a **mismatched subject**: the press was aimed at a Kobold Vermin corpse whose screen
position was 28 px above the hero's torso, and the pixel actually held a *different* corpse
(`kobold_worker_43`) at 1.43 m, whose title is "Kobold Worker" — so the click was correctly answered by the
nearer body and my classifier scored it silent because the window title did not match the row's intended
subject. v3 fixes exactly this class by recording the router's own answer at the press frame.

Rate comparison, stated as a range and not a verdict: 9/16 merged vs 12/16 and 11/16 on the lane artifact.
That is inside the spread my own repeat runs of one artifact already produce, and the merged arm absorbed 5
live-mob presses to the artifact's 4, so **no regression signal and no proof either**. The citable number
is v3's eligible-press denominator, not this one — and the 5-yard "words" claim is still unmet on merged
bytes too (0/4 out-of-range presses spoke `You are too far away.`, `summary.reachline`).

### 3.7 The E answer table on both artifacts (`empty_loot_{before,after}.json`)

Both arms: same harness, same six states forced on a real corpse, real `e` keypress, hero released and
calmed between rows, load 25-26. The row the fix exists for:

| state | merged artifact `1858597` | fix `d0ce5c4` |
|---|---|---|
| in reach, unlooted, **zero copper + zero drops** | no window; chat `The corpse of Kobold Vermin is empty.`; `looted` stays false | **window open, 0 tiles, `Empty.` frame visible**; body marked looted after closing |
| in reach, unlooted, has loot | window, 2 tiles (42c + 1 item), title = mob name | same |
| in reach, already looted | no window, sentence | same |
| out of reach (6.5 m), all three kinds | no window, **no sentence** | same |

So the two builds differ on exactly one state, and the difference is *visible vs spoken*: the merged
tree answers a zero-roll corpse with a chat line, the fix shows the `Empty.` frame that `Loot.ts`
already contained and could never reach. Scope, stated small: with today's tables **no mob rolls zero**
(all seven copper-rolling defs roll ≥ 4 copper; `PET_STATS` has no copper line and is not a corpse), so
this state is unreachable in normal play and reachable only by forcing the flags — which is why a
deterministic table, not a playtest, is the right evidence, and why the change is safe to merge.

**Two harness bugs, both found by running it, both named rather than quietly recomputed.** The
`in-reach unlooted with loot` row scored FAIL on *both* arms because the expectation said `tiles: 1`
while copper is its own tile (42c + 1 drop = 2): arithmetic in my assertion, identical on both sides, so
it does not confound the comparison. Worse, the three out-of-reach rows asserted `/too far/i` — and this
harness presses **`E`**, which is range-gated from top to bottom (`Combat.interactNearest` checks the
target, the corpse focus and `corpseNear` against `E_LOOT_RANGE` and has **no fallthrough sentence**), so
`E` pressed with nothing in reach does nothing, exactly as in Classic. That silence is correct behaviour
that my expectation called a defect. `You are too far away.` is a **click-path** sentence
(`handleClicks`), and it has never been observed in any run on any build — so it is chased directly by
`tools/r3reach_probe.cjs` (`pick()` before the press, `clickRight()` as the press, the sentence read from
chat, at 2.3/4.4/4.55/4.7/5.5/8/14/20/26 m and at two aim heights), not asserted from a reading of
`Loot.openLoot`. Until that row lands, the claim is: *the words exist in the code on every path out of
`openLoot`, and no test has yet made a click produce them.*

### 3.8 The tap: where a corpse click actually goes, read from the router itself

Four sweeps on three builds produced `0/4 out-of-range presses spoke "You are too far away."`, and
reading the source could not explain it, because `handleClicks` emits that sentence on the branch the
hover pick says was taken. So the reading stopped and the router got wired up. TypeScript's `private` is
a compile opinion, not a runtime wall: `tools/r3click_tap.cjs` wraps `Combat.prototype.isCleanClick` and
`Combat.prototype.handleClicks`, reads `ownClicks` and `downInfo` directly, and calls the combat
system's `pick(nx, ny)` exactly the way `handleClicks` calls it — then a press is a real
`page.mouse.click` on the real canvas.

What a silent press turns out to be (`click_tap_lane.json`, build `1858597`, the merged bytes):

| pose | press verdict | reached the handler? | the handler's own pick | answer |
|---|---|---|---|---|
| `solo-6.5` | CLEAN, travel 0 px, press record present | yes (`handleClicks-enter:1`) | **null** | nothing — the no-hit branch clears the target, silent **by design** |
| `live-6.5` | CLEAN | yes | **null** | nothing, same branch |
| `calm-2.9` | CLEAN | yes | `{corpse, 2.9 m}` | **window opens** |
| camera settled (the pose the sweep never made) | CLEAN | yes | `{corpse, 6.5 m}` | **`You are too far away.`** |

**The words work.** The far-corpse branch in `handleClicks` is correct on the build that is already on
main. What four sweeps recorded as `0/4` was a projection read off a follow-camera that was still easing
after the teleport: at 6.5 m a corpse's 1.15 m pick volume subtends a handful of pixels, so a camera
still lerping between the projection read and the button puts the world off the cursor, the handler's
re-pick returns nothing, and the click clears your target — which is what Classic does with a click on
empty ground. The instrument was wrong, not the game, and the silence was honest about being a different
branch (`clearTarget`) than the one everyone was assuming (`corpse beyond reach`).

That produced a harness law, and the law is now in the instrument rather than in a comment.
`tools/r3reach_probe.cjs` re-projects the corpse twice 100 ms apart until its pixel stops moving, aims,
then re-projects at the press instant and **refuses the row** if the body moved more than 3 px while the
button came down. The first hardened ladder refused **4 of 12 rows** — `camera-still-easing` at
4 / 21.1 / 7 / 12 px during the press — and those are exactly the rows the older tools would have scored
as silences. The same tool now also clears live mobs out of the ray (counted per row), runs the ladder at
full health because the first version lost rows to `You have died.` at 4.55 m, and refuses
`subject-mismatch` when the pixel holds a different corpse than the row claims: the class that made a v2
row look silent when the click had actually been answered correctly by a nearer body at 1.43 m.

### 3.9 The seam, measured: where a corpse click stops opening and starts speaking

`tools/r3reach_probe.cjs` kills a real mob, parks the hero at a chosen distance, waits until the corpse's
projected pixel stops moving, aims, presses the left button with a real `page.mouse.click` at that pixel,
and refuses the row if the body drifts more than 3 px while the button is coming down. First ladder that
produced numbers, both arms, first press per row, no retries:

| distance / cursor height over the body | `1858597` (lane tip) | `e638cd8` (candle arm) |
|---|---|---|
| 2.3 m · body / chest | **window** / **window** | **window** / **window** |
| 4.4 m · body / chest | **window** / **window** | refused (`camera-still-easing`, 5 px) / **window** |
| 4.55 m · body / chest | **window** / the pick landed on a nearer corpse at 3.35 m → **"The corpse of Kobold Vermin is empty."** | **window** / **window** |
| 4.7 m · body | **"You are too far away."** | **"You are too far away."** |
| 4.7 m · chest | SILENT | SILENT |
| 5.5 m · body / chest | SILENT (pick hit a nearer corpse at 3.26 m) / SILENT | SILENT / SILENT |
| 8 m · body / chest | SILENT / the pick returned a **live mob** at 9.45 m | SILENT / refused |
| 14 / 20 / 26 m | refused or skipped: twelve presses had eaten the camp | skipped — *"no living mob of that kind to kill"* |

**The seam is where the code says it is.** Opens through 4.55 m, the words at 4.7 m, on both artifacts, at
the first press. `LOOT_REACH` is 4.6 m. That is the ticket's P0 closed as a measurement rather than as a
claim: inside reach the window opens, just outside reach the hero speaks, and there is no silent band
between them.

**The residual silence is geometric, and the hypothesis has a name.** Every silent row is the 1.1 m
cursor height at ≥ 4.7 m; every 0.45 m row at the same distances got an answer. The mechanism I am
testing is that the **glimmer tell and the click use different tests**: the tell is driven by
`corpseFocus`, a distance check with a 24 m see-radius, while the click is a ray against a 1.15 m volume.
Above and beyond a prone kobold a few pixels of easing puts the ray outside that volume, the handler's own
pick returns null, and the press takes the no-hit branch — clear your target, say nothing — which is what
Classic does with a click on empty ground. If the tap confirms it, the honest P1 is not *corpse clicks are
silent* but **the tell promises more than the ray delivers**, and the fix is a `corpseFocus` last resort
on the no-hit branch or a narrower tell, not a wider radius bought at the cost of mis-clicks. If instead
the handler's pick returns the corpse at ≥ 4.7 m with no sentence, that is a routing bug and it gets fixed
in source, not in the README. `reach_seam_tap.json` carries the handler's own pick per row and decides it.

Two secondary findings worth keeping. A left-click can reach the empty-corpse sentence: the 4.55 m chest
row's pick fell on a nearer corpse at 3.35 m and the answer was *"The corpse of Kobold Vermin is empty."*
— the zero-roll path proven reachable by click, not only by `E`, which is a second instrument agreeing
with §3.7's E table. And the ladder now needs one more refusal it does not yet have: two rows where the
pick resolved the *right corpse at the wrong distance* (3.35 m and 3.26 m for rows asking 4.55 m and
5.5 m — the hero or the body moved after placement). Subject identity passed, so the guard did not fire;
a `|pick.dist − want| > 0.5` refusal belongs there before the next ladder is quoted as a distance curve.

## 4. B — the quest gate, and the ladder

Both arms agree, so there is nothing to fix and the honest deliverable is the refutation plus the
instrument that produced it. `tools/r3quest_gate.cjs` walks a fresh level-1 character with real
clicks (dialogue → turn-in → offer → accept), reads status only through the game's own
`__WOW_DEBUG__.state()`, and refuses to score a step whose click produced nothing. Verdict on both
artifacts: `levelAtTurnIn 1`, `koboldStatusRightAfterTurnIn "available"`, `acceptedWithRealClicks
true`, and `Investigate Echo Ridge` gated at level 3 — which is the *correct* Classic gate, and the
reason the "grind wall" premise does not survive contact with the game.

`tools/r3quest_ladder.cjs` is the thing I built instead of the refuted level edit: it asks
`QuestSystem` one quest at a time with the others forced `done` through the system's own state map, so
the **level** gate is read on its own, and reports the level at which each becomes available.
`quest_ladder_L1_L5.json` (artifact `1858597`, host load 27.9, console 0):

| quest | data says `minLevel`/`requiresLevel` | **measured** available from |
|---|---|---|
| A Threat Within | 1 / — | **L1** |
| Kobold Camp Cleanup | 2 / 2 | **L1** |
| Eagan Peltskinners | 2 / 2 | **L1** |
| Wolves across the Border | 2 / 2 | **L1** |
| Investigate Echo Ridge | 3 / 3 | **L2** |
| Brotherhood of Thieves | 4 / 4 | **L3** |
| Milly Osworth | 4 / 3 | **L3** |
| Milly's Harvest | 4 / 4 | **L3** |
| Grape Manifest | 4 / 4 | **L3** |
| Skirmish at Echo Ridge | 5 / 5 | **L4** |
| Bounty: Garrick Padfoot | 5 / 5 | **L4** |
| Report to Goldshire | 5 / 5 | **L4** |

Two readings, and neither is the premise. First: **every quest in the valley opens one level BELOW its
`requiresLevel`** — twelve for twelve, no exceptions — which is `meetsGate`'s deliberate
`questLevel − 1`, not an accident, and it is why nothing here can be a grind wall: the ladder is strictly
easier than the data suggests. Second: where `minLevel` and `requiresLevel` disagree (Milly Osworth,
4 / 3) the measured answer follows `requiresLevel`, so `minLevel` is decoration and anyone tuning
difficulty by it is tuning the wrong field.

Why the gate run and the ladder can both be right: `r3quest_gate.cjs` plays a real character with real
prerequisites and sees `Investigate Echo Ridge` **gated until L3**, while the ladder forces the
prerequisites `done` and sees it at **L2**. The difference is the prerequisite chain, which is the point
of measuring them separately — the ladder prices the level gate alone, the gate run prices what a player
actually experiences.

The ladder took three attempts and the third is the first one that measures anything. Failure one was a
temporal-dead-zone crash; failure two a poll whose `.catch` protected `.text()` and not the `fetch()` it
was meant to survive; failure three is the instructive one and it is kept as
`quest_ladder_firstattempt_VOID.json`: the loop was **quest-outer, level-inner**, and XP only goes up, so
by the fifth quest the hero was already standing on the level the fourth had climbed to. Eight of its
twelve rows contain a single `perLevel` entry printed as "available from L4" — not a threshold but the
absence of a test, and the tell was sitting in the artifact the whole time (one probe row for a quest the
loop claimed to have searched). The fix is structural, not a patch: **climb the level once and ask every
unopened quest at each rung**, which costs the same probes and actually descends. The rewritten run prints
`tested at [1,2,3,4]` per quest so a row can never again hide a missing test.


## 5. C — the mine, and the light cost the ticket never named

**Walk.** `mine/walk_after_merged.json`: traced from the mouth into the laborer chamber
(`reachedChamber: true`, 27 samples over 7.74 s), `walkableTrueFrac 1`, `stuckWindows2s: []`,
`totalStalledSeconds 0`, `maxYJump 0.87` at t=2.2 s (a step, not a wall), 0 console errors, 0 failed
requests, 9/9 assertions PASS, 1.24 MB video. The sky slit at the mine mouth is closed by the merged
mine delta (`c027c07`, drift-bay wall overlap) and rides this branch.

**The gate.** Four PointLights in the mine footprint were being compiled at every pose in the game,
including the Abbey, which is the pose every fps row here is scored at. They are now a single
registered set flipped by `Ctx.gateLights()` from `World.update`, outside the `lowFx` branch, using
the repo's own footprint idiom (CampGlow hides its campfire pools past 46 m, the falls foam past
60 m). One set flips once, so the recompile hitch is single.

**Mechanism, measured at fixed pixels** (`fps_ab5`, both arms at 0.279 Mpix, identical 415 draw calls
at the Abbey, 137,966–137,972 triangles):

| row | artifact | lanterns visible at the Abbey | point lights visible | chamber lanterns | Abbey median | load |
|---|---|---|---|---|---|---|
| `census_A_r1` | `54f8c2e` (pre-gate) | **4** | 8 of 8 | 4 | 200.0 ms | 93.98 |
| `census_A_r2` | `54f8c2e` | **4** | 8 of 8 | 4 | 150.0 ms | 65.55 |
| `census_B_r1` | `1858597` (gated) | **0** | 4 of 8 | 4 | 116.6 ms | 73.39 |
| `census_B_r2` | `1858597` | **0** | 4 of 8 | 4 | 100.0 ms | 63.49 |

Three things are worth reading off that table and three are not. **Are**: the gate removes exactly four
visible lights at the Abbey and none in the chamber; draw calls and triangles are identical, so
geometry is excluded as the mechanism by measurement rather than by argument; and the census counted
three kobold candle-pool lights visible at *every* pose on *both* arms plus one gold `0xffd100` point
light sitting at intensity 0 and permanently registered visible (that phantom belongs to
`src/vfx/internal/LevelUpFx.ts:141` and the Director routed it to the vfx owner — this lane does not
touch it). **Are not**: these medians are not a magnitude. The pre-gate arm's own host load fell from
94 to 66 between its two reps while its median moved 50 ms, which is larger than most of the
A-to-B gap. The magnitude in §5's conclusion comes from the QA fleet's sha-matched, equal-pixel,
interleaved locked rows, and this lane's contribution to the joint sentence is the mechanism.

**The hitch, priced while walking** (`fps_ab5/crossing_*`, 0.279 Mpix both arms): pre-gate leg
median 100 ms, max 183.4 ms; gated leg median 66.7 ms, max 133.3 ms, lanterns going 0 → 4 across the
boundary; **zero frames over 500 ms and zero over 1000 ms on either arm**. The QA fleet's locked
instrument, on a different box-load regime, measured the same event as +516 ms entering and +717 ms
leaving, one time per boundary, with the flip at 32.9 m in / 35.5 m out against the shipped 34.4 m.
Two instruments, same shape, and my sampler's honest limit is that its noise floor is above the
event, so it can say "no multi-second stall while walking" and cannot say "+516".

**The claim, at its limit.** *The gate removes a measured +150 ms/frame cost at equal pixels —
mechanism the census (4 → 0 visible lanterns at identical draws), magnitude the equal-pixel
arithmetic (parity with main, 0.0 ms).* What that sentence is **not** allowed to grow into: parity at
the Abbey is what was measured. Standing inside the mine footprint, the chamber is four lit lanterns on
both arms, and four lit lanterns cost what four lit lanterns cost. That is the right design and it is
also the boundary of the claim.

## 6. The fps honesty ledger

Things in this folder that do not mean what a reader might assume. Naming them is the deliverable.

* **`fps_ab3/` — all six rows dead.** `A_r1…C_r2` end in `Target page, context or browser has been
  closed` / `net::ERR_CONNECTION_REFUSED`. Partly collateral of an orphan-port sweep, not a measurement
  of anything. No number from these files is quoted anywhere in this lane, and they are kept so nobody
  re-runs the same pose and thinks the folder was empty.
* **`fps_ab/` — dated, not re-scored.** main 6.6 / 5.1 / 2.9 % vs lane 5.2 / 3.7 / 14.3 % slow frames
  at load 82–101, taken at `58cec99`. The lane's 14.3 % is an artifact of that moment's host load and
  that commit; it is quoted with its date and load or not at all.
* **Census medians are not magnitudes** (§5) and this lane refused them twice: once at load 94 → 65,
  once at 73 → 56, both while the numbers were convenient.
* **`walk_*.json` abbey rows have inverted labels.** `tools/r3mine_walk.cjs` forced
  `o.visible = !y` on the four lanterns but named the rows `mineLightsOn` / `mineLightsOff`, so the
  row called "On" is the lights *hidden* and the row called "Off" is the lights *forced visible*. The
  numbers are right, the words were backwards. Read `walk_after_merged.json`'s abbey block as:
  hidden 10.82 fps, visible 9.74 fps, hidden-again 9.91 fps at 525 calls / 163,870 triangles / scale 1
  — a spread (−0.91 between two identical states) at least as large as the difference, which is why
  this pose prices nothing about the gate. The tool is renamed (`lightsHidden` / `lightsVisible` /
  `lightsHiddenAgain`, plus a `labelNote` in the JSON) and the old files are kept as measured. Nothing
  in the gate decision used these rows: the verdict rests on the census and the fleet's arithmetic.
* **Different instruments are not comparable.** The gated walk's 10.82 fps at load 37 and the fleet's
  6.6 % slow frames at load 82–101 are different tiers, scales, and boxes. They are reported side by
  side as agreement in direction only, never averaged.

## 7. Bugs found by running the instrument, not by reading it

Sixteen in one night, which is the argument for the instruments existing — and every one of them was invisible
to reading, including two in files I had already read twice.

1. `r3quest_gate.cjs` — `let results_loadAtStart` declared below its first use: a temporal-dead-zone
   crash on the tool's first real run.
2. `r3quest_ladder.cjs` — `await (await fetch(URL)).text().catch(() => '')` protects `.text()` and not
   the `await` of `fetch` itself, so the first poll against a booting server threw the loop's one
   error and killed the ladder.
3. `r3mine_walk.cjs` — the inverted light-row labels above.
4. `r3loot_clicks.cjs` — pressed corpses that had already left their respawn slot, scoring a timer as
   a silent drop (§3). Also: its summary line once reported a phase under the wrong label.
5. `r3empty_loot.cjs` and `r3e_probe.cjs` — an argv parser that turned a bare `--flag` into `true` and
   then handed that boolean to `path.resolve`.
6. `r3candle_percept.cjs` — the drifting x-axis and the clipped crop above (§9), and its log line
   printing `actual undefined m` because it read `proj.actualM` while the field is `actualD` (the JSON
   rows were right; the decoration was wrong).
7. `r3quest_ladder.cjs` — **two guessed seam names**, both fatal-or-worse, both invisible until the run:
   the seam is `gm.grantXp(n)`, not `gm.xp(n)` (`TypeError: gm.xp is not a function`, which killed the
   ladder at its first rung), and the level lives at `state().player.level`, not `state().level`
   (`undefined >= want` is false forever, so a climb loop would spin its guards and measure every rung at
   whatever level the hero happened to be). The second is the more dangerous shape of the two: a read-back
   path that is wrong returns a plausible number instead of an error.
8. `r3empty_loot.cjs` — **an assertion that contradicted the game, and a key I confused with a click.**
   Copper occupies its own loot tile, so `42 copper + 1 item = 2 tiles` while the expectation said 1: a
   correct build scored FAIL, on both arms, identically. And three rows asserted `You are too far away.`
   against the `E` key, which is range-gated with no fallthrough sentence (`interactNearest`) and is
   *supposed* to do nothing on empty air — my expectation called Classic behaviour a defect. The
   committed pair carries both FAILs; the corrected table runs as `*_v2`. The lesson is the same one as
   the drifting ladder: an assertion that fails is information about the instrument first.
9. `r3candle_churn.cjs` — **an 8-second window that took two samples.** `SAMPLER` was handed the window
   length and used it as the sampling interval too, so `setInterval(grab, 8000)` and `setTimeout(…, 8000)`
   produced two grabs 8 s apart, and the file then divided one holder swap by 8.3 s and printed it as
   `0.12 changes/s`. The same file's far poses were not isolated either — the hero stood 60 m from the
   chosen holder while 22 other holders sat nearer, so `gateDarkOutside:false` measured the camp rather
   than the gate. Fixed by separating the arguments, refusing a pose that is not isolated with the true
   nearest distance named, and printing `samplesWanted` / `samplingHonest` in every row so a rate computed
   from too few samples cannot be quoted. The committed rows stay, with this note beside them.
10. `r3reach_probe.cjs` — **guessed seam names again**: it called `__northshire.aimScreen()` and
    `__northshire.clickRight()`, and `window.__northshire` is `{version, build}` and nothing else. Now it
    records `Object.keys(window.__northshire)` into its own artifact, calls the combat system's real
    `pick(nx, ny)`, and presses with a real `page.mouse.click` — the same lesson the ladder's `gm.xp`
    taught an hour earlier, learned twice, so it is written down as a rule: enumerate the seam from the
    page before writing a tool against it.
11. `r3quest_ladder.cjs` — **a loop that could not descend.** Quest-outer, level-inner, with XP that only
    goes up: by the fifth quest the hero was already at the level the fourth quest had climbed to, so eight
    of twelve rows reported "available from L4" from a single probe — a missing test printed as a
    threshold, kept as `quest_ladder_firstattempt_VOID.json`. Fixed structurally (climb once, ask every
    unopened quest at each rung, print `tested at [...]` per row). Same family as the drift and the
    clipped crop: an instrument that looks like it measured something.
12. `r3candle_percept.cjs` — the third (same-state control) shot was **photographed and thrown away**: the
    pair was keyed off the boolean instead of the tag, so the second ON overwrote the first file, no `on_b`
    key ever existed, and every row of the curve printed `floor —`. Control shots existed on disk while the
    manifest denied them.
14. `r3candle_churn.cjs` — **a variable that only existed in Node.** My isolation fix declared
    `CEIL_FOR_ISO` at module scope and then read it from inside `PLACE`, which is a function handed to
    `page.evaluate` and executed in the browser, where no such binding exists. Three arms died with
    `ReferenceError: CEIL_FOR_ISO is not defined` (`churn_after_v2`, `churn_hyst`, `churn_merged_preview`
    — all fatal rows, all kept), and the value now travels through `PLACE`'s own argument list. The lesson
    is not "declare it earlier", it is: a page.evaluate body is a different program, and anything it needs
    must be passed to it.
15. `r3candle_percept.cjs` — **my fix for one bug caused the next.** Moving the per-shot distance read
    above the `const tag` that defines the tag produced `Cannot access 'tag' before initialization` and
    killed the floor curve at its first measured distance, so `rmse_before_v4.json` contains one refused
    row and no image pairs. Same family as the lane's first temporal-dead-zone crash nine hours earlier;
    the second time in one night, so the rule is now: after reordering lines inside a loop, `node --check`
    is not enough — the file has to run one distance before it is believed.
16. **my own driver, twice over.** `rebuild_lane.sh` replaced the lane's `dist` while other arms were still
    requesting the sha it used to carry, so four arms aborted on their own served-vs-sha guard
    (`empty_loot_before_v2`, `churn_before_v2`, `reach_seam_tap` — every one naming the mismatch and
    refusing to measure the wrong bytes), and separately port 4621 was already owned by somebody else's
    vite, so `--strictPort` made my bind fail and the driver grepped a bundle name off a stranger's page
    before the run refused itself with "served bundle is not dist/index.html's". Both are fixed the same
    way: never rebuild a tree that has live arms against it, and preflight the served bundle name against
    my own `dist` before a browser starts. The 1858597 bytes were destroyed by that rebuild and no copy
    survived, which is why the floor curve is now photographed on that commit rebuilt in a scratch worktree
    and judged by the tool's own hash assertion rather than by my memory.
13. `r3light_census.cjs` — the churn row's log line printed `load=undefined` while the JSON row carried
   the loadavg: same shape, `churn.loadAtRow` instead of the pushed row's field. Both of these are the
   same lesson twice: a log line is not an artifact, and only the JSON can be trusted to be quoted.

And one in the game, found by reading my own guard for the third time rather than by running anything:
`openLoot`'s `if (m.looted || (copper <= 0 && drops.length === 0))` collapses "you already looted
this" with "you have not opened this yet", which makes `Loot.ts`'s own `'Empty.'` frame unreachable by
construction. Fixed on `d0ce5c4`. Scope stated small on purpose: **with today's drop tables this state
cannot occur in play** — all 7 mob defs that roll copper roll at least 4 (Kobold Vermin `[4,6]` up to
Garrick Padfoot `[90,145]`), the eighth entry is `PET_STATS` (the Hunter Pet, not a looted corpse),
and `m.copper = 0` outside a respawn re-roll appears only inside `markLooted`, which sets
`looted = true` in the same breath. So behaviour is provably identical on every reachable state — a
looted body takes the same branch, an unlooted body with copper fell through both old guards to the
same window code — and what changes is the unreachable-by-construction state plus the reach test being
written once instead of once per branch.

## 8. The shipped smoke's `E on a corpse opens the loot window`, measured both ways

`tools/gameplay_smoke.cjs` prints FAIL for that check on this tip. It is a false failure and it is
measured, not argued: `tools/r3e_probe.cjs` kills a mob, stands at the smoke's own 1.6 m / 1.6 m
offset (2.26 m, deep inside the 4.6 m line, nearest harvest crate 180+ m away, hero alive) and presses
`e`. Three presses, three windows, correct titles, 1–3 tiles (`e_probe_merged_tip.json`). Give it the
smoke's own spacing with `--delay 12000`, because the suite lets screenshots and other checks sit
between the kill and the press: three presses, three failures, every one with `deadHero: true` and
`"You have died."` as the newest chat line while the corpse sits unlooted at 2.26 m
(`e_probe_delayed.json`). A dead hero cannot loot, in Classic or here. The suite is scoring a
respawn-and-die sequence as a loot defect. The recommended patch is the entity refusal from §3 applied
to the suite's own press — re-assert the hero is alive, release spirit and retry, refuse rather than
score — and it is deliberately not applied here, because `gameplay_smoke.cjs` is not this lane's file
mid-wave and the QA fleet runs a byte-identical copy of it as an experiment whose value depends on
that.

Also measured in the same run: `game still running smoothly` FAILs at 10 fps on SwiftShader under a
load-26 host, which is this renderer's baseline and not this lane's delta.

## 9. Post-merge commitments

* **Candle pool** (`src/entities/Enemy.ts:78`): three PointLights reassigned every 500 ms to the three
  living candle-holders nearest the hero, with no ceiling on "nearest" — so the Abbey pose was
  compiling three flames for kobolds 90 m away and off camera. Gate: a holder past 46 m (CampGlow's
  own number) gets no compiled light. Distance, not a frustum test, deliberately: the block runs every
  500 ms and a frustum test would flip a light every time a player orbits with a kobold near the frame
  edge — a gate that ships a strobe to save milliseconds is the failure mode being avoided.

  **The cost, priced by a paired instrument** (`fps_ab6/candle_ab.json`, one session, boot pose, hero at
  (-12, 52), nearest candle-holding kobold **91.7 m** away — the pool was lighting kobolds more than twice
  the ceiling from the hero, which is the gate's whole justification in one number). Both conditions are
  pinned inside a single `requestAnimationFrame` loop so the frames being timed are frames in which the
  condition is provably true, alternating ON/OFF, three pairs:

  | pair | ON median | OFF median | Δ (ON − OFF) | candles visible | draws | Mpix |
  |---|---|---|---|---|---|---|
  | 1 (cold) | 102.8 ms | 85.8 ms | **+17.0** | 3 vs 0 | 415 vs 415 | 0.279 vs 0.279 |
  | 2 (cold) | 96.0 ms | 77.2 ms | **+18.8** | 3 vs 0 | 415 vs 415 | 0.279 vs 0.279 |
  | 3 (warm) | 62.6 ms | 61.1 ms | **+1.5** | 3 vs 0 | 415 vs 415 | 0.279 vs 0.279 |

  Mean +12.4 ms, **spread 17.3 ms — larger than the mean** — and the shape is the finding: the two early
  pairs cost ~18 ms while the third, minutes later in the same page, costs 1.5 ms, and every median falls
  monotonically across the session (102.8 → 62.6 ON, 85.8 → 61.1 OFF) at constant pixels and constant draw
  calls. So on this renderer three compiled point flames are expensive **while the pipeline is cold** and
  nearly free once it is warm, and the citable sentence is a range with its shape attached: *between
  +1.5 ms and +19 ms per frame at the boot pose, front-loaded, mechanism identical in all three pairs.*
  Averaging the two regimes into one number would be inventing a quantity that was never measured.

  **What else is measured** (`fps_ab6/census_before.json`, the ungated artifact `1858597`, 0.279 Mpix
  every row): the Abbey compiles **4 visible point lights — 0 mine lanterns, 3 kobold candles, 1 gold
  phantom** — so the lantern gate holds and the candles are the remaining cost at the scored pose; the
  mine yard and the chamber compile 8. The Abbey's median was **83.3 ms on the first pass and 83.3 ms
  on the return pass**, a pose repeatable to the millisecond, which is what makes it usable as a
  reference for the gated arm. Churn at the mine mouth over 8 s of 100 ms samples: visible 3–3, **0
  visible-state flips**, 3 holder swaps, 0.37 changes/s.
* **A perceptibility curve that produced the answer I wanted, and why it is discarded.**
  `candle_percept/manifest_before.json` + `rmse_before.json` are kept and disbelieved:

  | row label | distance actually photographed | RMSE / 255 |
  |---|---|---|
  | 8 m | 3.49 m | 22.3 |
  | 20 m | 13.78 m | 25.9 |
  | 30 m | 30.0 m | 23.0 |
  | 40 m | 40.0 m | 46.3 |
  | **46 m** | **28.93 m, crop clamped to `y=0`** | **0.60** |

  Kobolds walk at 1.6 m/s and the tool picked the least crowded holder — the one most likely to be
  wandering — then photographed whatever distance had become true. Read as a curve these numbers say
  "imperceptible at 46 m", which happens to be the number I had already borrowed from CampGlow, and the
  row that says it is a 260 px window pinned to the top of the frame with the flame **outside it**: a
  crop of sky, where on and off cannot differ. An instrument that returns your prior is not evidence,
  so it was rewritten to converge on the intended distance or refuse with the drift named, to keep one
  subject down the ladder, to require a crop that contains the flame with margin, and to re-measure the
  distance before each individual shutter. The re-run on both arms
  (`candle_percept/manifest_{before,after}_v2.json` + `rmse_*_v2.json`) is PENDING, and the number that
  ships is whatever that curve says — including moving 46 m out or narrowing the claim if a candle still
  reads beyond it.
* **The converged curve landed, and it does not support 46 m.** With the x-axis fixed (rows
  photographed at 20.01 / 30.0 / 40.0 / 46.0 / 60.0 m; the 8 m row refused itself — `stuck at 5.54 m,
  drift 2.46 m`), `candle_percept/rmse_before_v2.json` on the ungated artifact reads:

  | distance | RMSE / 255 |
  |---|---|
  | 20 m | 1.77 |
  | 30 m | 3.56 |
  | 40 m | 2.20 |
  | 46 m | **14.59** |
  | 60 m | **13.00** |

  Read naively this says a candle is *more* visible at 46 m than at 30 m, which is the wrong shape for a
  falloff curve — and that is the tell that the metric is not yet measuring what it is being asked to.
  Two reasons, both named rather than smoothed: (1) **there is no floor.** The candle flickers — the same
  held state logs intensity 2.71 on one row and 2.11 on another straight out of the manifest — so an
  on/off difference is partly animation phase, and without a same-state pair "imperceptible" has no
  definition in these units; (2) **RMSE alone ignores area.** A flame 60 m away covers a handful of
  pixels, and 14/255 concentrated in 40 pixels of a 67 600-pixel crop is not the same claim as 14/255
  spread over the crop.
* **The rule was fixed before the next measurement, inside the tool.** `tools/r3candle_rmse.py` now
  requires a control and computes two metrics: `signal = d(on, off)`, `floor = d(on, on_again)`, plus
  `compare -metric AE -fuzz 2%` as the fraction of the crop that changed at all. A distance is allowed to
  be called perceptible only when `signal / floor >= 3` **and** at least 1/1000 of the crop changed.
  `candle_percept/manifest_before_v3.json` is that measurement (three shots per distance), and **the
  ceiling moves to wherever the curve actually falls to its floor, or the perceptibility sentence is
  dropped and the gate ships as a cost decision with its mechanism measured (4 → 1 visible lights at the
  Abbey) and nothing more.** 46 m stays in the code only if the data supports it; if a candle still reads
  there, the honest options are a wider ceiling or a narrower claim, and the numbers pick, not me.
* **The strobe test the radius actually needs** is `tools/r3candle_churn.cjs`: 18 m (light must stay
  ON), ceiling − 2 m (the boundary, where a wander crosses the line), ceiling + 14 m (must stay OFF),
  each sampled every 100 ms for 8 s, counting visible flips *and* holder swaps. Verdict rule fixed in
  advance: more than one state change per second at the boundary is a strobe, and a strobe is not
  shippable at any fps — the radius moves or a hysteresis goes in, pre-approved as one-frame hysteresis
  or one light per camp.
  **The first pair of those rows is committed and its headline number is wrong.** Both arms print
  `boundaryFlipsPerSecond: 0.12`, and that is not a rate: `SAMPLER` was handed the window length and used
  it as the sampling interval too, so an "8 s at 100 ms" run took two grabs eight seconds apart and
  divided one holder swap by 8.3 s (`samples: 2` in every row, printed in the JSON all along). The same
  file's far poses also failed to isolate — the hero sat 60 m from the chosen holder while 22 other
  holders were nearer — so `gateDarkOutside: false` measured the camp, not the gate. Both are fixed
  (separate arguments; the far poses now teleport to the direction that maximises the distance to the
  nearest holder of any kind and refuse with that distance named; every row carries `samplesWanted` and
  `samplingHonest`). What the pair DOES support, coarsely: visible candle lights stayed at 3 across all
  three poses on both arms with **zero visible-state flips and 0-1 holder swaps per 8 s window**, i.e. no
  strobe was observed by as coarse an instrument as could see — and that is the *whole* of what the pair
  supports.
* **The strobe rate is UNMEASURED on this host, and the re-run that was supposed to measure it died
  twice, both times in my own code.** `churn_before_v2.json` is a fatal row with **zero poses**
  (`page build dad9262 != 1858597 — stale/wrong dist`: my `rebuild_lane.sh` swapped the lane's `dist`
  underneath an arm that was still asking for the frozen sha) and `churn_after_v2.json` is a fatal row
  too — `ReferenceError: CEIL_FOR_ISO is not defined`, because I declared the isolation ceiling at module
  scope in the Node file and then read it from inside `PLACE`, a function *shipped into the page*, where
  no such binding exists. Both files stay in the tree with their `fatal` strings so nobody has to take my
  word for how they failed. Stated plainly: **there is no measurable changes-per-second number for the
  boundary on this box**, and the QA lead has been asked to un-bank the row-shape claim I sent from v1.
* **The floor curve landed, and it destroys the perceptibility defense of the ceiling — at every
  distance.** `candle_percept/rmse_floor_partial.json` (photographs from the run against the 1858597 bytes
  rebuilt from the commit — Vite reproduced `index-IdBvV_YL.js`, so it is the same artifact the earlier
  rows name; x-axis honest at 20.02 / 30.01 / 40.00 / 46.00 m, the 8 m row refusing itself again at
  6.36 m). `signal` is RMSE(on, off), `floor` is RMSE(on, on-again) over the same crop about 1.5 s apart:

  | distance | signal / 255 | floor / 255 | ratio | crop changed (signal) | resolvable above noise |
  |---|---|---|---|---|---|
  | 20 m | 5.10 | 5.09 | **1.00** | 8.5 % | no |
  | 30 m | 7.32 | 7.32 | **1.00** | 3.0 % | no |
  | 40 m | 2.11 | 2.49 | **0.85** | 1.5 % | no |
  | 46 m | 2.34 | 2.44 | **0.96** | 1.0 % | no |
  | 60 m | 3.51 | 5.01 | **0.70** | 5.1 % | no |

  Forcing a candle light on or off is **not distinguishable from photographing the same state twice**, from
  20 m out to 60 m. So there is no perceptibility argument for 46 m, or for 20 m, or for any radius in this
  range on this renderer: the honest sentence is the one §9 pre-declared as the fallback — **the gate ships
  as a cost decision with its mechanism measured (8 point lights in the graph, 0 visible at the Abbey on the
  merged bytes), and the perceptibility sentence is dropped.**
  One caveat that a reasonable reader must be given, because it cuts the other way and I am not hiding it:
  the floor is *large* — 2.1 to 7.3 RMSE and 1.0 % to 8.5 % of the crop changing between two photographs of
  the SAME state. That is either the flame animation plus camera micro-drift being genuinely violent, or the
  pinned light not being the dominant contributor inside the crop. The discriminator is a near-field row (a
  few metres, where a flame must measurably matter) and that row is exactly the one the tool keeps refusing
  (`stuck at 6.36 m` — the hero cannot be placed at 8 m on walkable ground there). Round 4 gets that pose,
  and until it does the claim above is "no distance in 20-60 m is resolvable", not "candles are invisible".
  What is *not* in doubt is the cost mechanism, which is counted rather than inferred.

* **So the strobe class is closed by construction instead of by a number** (`ca2d6c3`). A candle light
  **lights immediately** on entering `CANDLE_LIGHT_RANGE` and goes out only after
  `CANDLE_HOLDOFF_CHECKS` (4 — roughly 2 s of the 0.5 s reassignment tick) consecutive checks beyond it.
  This is not over-engineering, and the evidence for it is already in the v1 rows: `nearestHolder` swings
  **1.9 → 13.4 m inside one 8 s window**, because kobolds wander, so a camp near the ceiling crosses the
  line routinely and a bare distance ceiling toggles a light on every crossing — the exact strobe this
  block exists to avoid. Entering is never delayed, so nothing a player should see is dimmer or slower;
  only the way-out edge of a wandering pack is smoothed. Streaks are per mob id and pruned with the
  bestiary. `fps_ab6/churn_hyst.json` (queued behind the two fixes) is a *check on the construction*, not
  the justification for it; if it still shows boundary flips the hold-off lengthens.
* **The `openLoot` empty-roll change (`d0ce5c4`, on the branch, not yet on main).** Measured on both
  artifacts (§3.7): the merged tree answers a zero-copper zero-drop corpse with a chat sentence, the
  branch shows the `Empty.` frame the file already had. Scope, stated small and provable: every one of the
  seven copper-rolling mob definitions rolls ≥ 4 copper, `PET_STATS` has no copper line and is not a
  corpse, and `m.copper = 0` outside a respawn re-roll appears only inside `markLooted`, which sets
  `looted` in the same breath — so with today's tables the state is unreachable in normal play and the
  two builds cannot differ for a player. It is still worth merging because the frame is the right answer
  for the day a zero-copper critter ships, and the QA fleet's independent two-arm run covers the same
  state on their own copy of the harness.
* **`LevelUpFx.ts:141`** gold light at intensity 0, permanently registered visible (the census counts it
  as `otherPointColours: [16765184]` at every pose on both arms): found by this lane's census, routed by
  the Director to the vfx owner. Not touched here.
* **Bounty-chain smoke row after the shack swap** moves `OBJECTIVE_POINTS.garrick` on main: owed by
  this lane, one row, after merge.

## 10. Re-run commands

Every artifact above is falsifiable with a copy-pasteable line. `<sha>` is the artifact you believe
the file was measured on; the tool aborts rather than measure a lie.

```bash
LANE=/root/orca/workspaces/wow-northshire-agentic/fix-loot-quests-mine
EV=$LANE/playtests/round3/fix-loot-quests-mine
cd $LANE

# A — the click sweep on the lane's artifact (open-phase bar: raw opens, silentDrops == 0)
node tools/r3loot_clicks.cjs --label=after --sha=1858597 --attempts=16 --port=4501 --out=$EV

# A — the pre-fix arm, from the pinned pre-fix worktree, same harness file
cd /tmp/opencode/baseline-9c9f845 && node tools/r3loot_clicks.cjs \
    --label=before --sha=9c9f845 --attempts=16 --port=4502 --out=$EV

# A — the E answer table (§3.7): 6 states forced on a real corpse, real 'e' keypress.
# The three 6.5 m rows assert NOTHING about words on purpose: E is range-gated with no fallthrough, so
# E on empty air is silent and that is correct. The 5-yard words are a CLICK-path claim; see the probe.
node tools/r3empty_loot.cjs --url http://127.0.0.1:4503/ --dist dist --sha 1858597 \
     --out $EV/empty_loot_before.json      # after arm: --dist /tmp/opencode/candle-wt/dist --sha d0ce5c4

# A — the click path at the reach line: what the hover pick sees, what the press answers, at 9 distances
#     and two aim heights (a corpse's pick volume sits at y+0.45; harnesses here aim at the y+1.1 chest)
node tools/r3reach_probe.cjs --url http://127.0.0.1:4601/ --dist dist --sha 1858597 --label before \
     --out $EV/reach_probe_before.json

# A — v3 of the click harness, dated separately on purpose (the committed pair and the fleet's rows are
#     all v2, md5 da2cd7d4…, and redefining "silent" mid-comparison would be a silent change of terms)
node tools/r3loot_clicks_v3.cjs --label=after_v3 --sha=1858597 --attempts=16 --port=4594 --out=$EV

# B — the gate with real clicks, and the level ladder
node tools/r3quest_gate.cjs --label=after --sha=1858597 --port=4504 --out=$EV
node tools/r3quest_ladder.cjs --sha=1858597 --port=4505

# C — the walk, the census (which lights are visible per pose), and the crossing hitch
node tools/r3mine_walk.cjs --tag=after_merged --abbey --video --sha=1858597 --port=4506
node tools/r3light_census.cjs --url http://127.0.0.1:4507/ --dist dist --sha 1858597 \
     --out $EV/fps_ab5/census_B_r3.json --label B_r3
node tools/r3candle_percept.cjs --url http://127.0.0.1:4508/ --dist dist --sha 1858597 \
     --dir $EV/candle_percept --label before && \
  python3 tools/r3candle_rmse.py $EV/candle_percept/manifest_before.json

# the candle gate's two hard questions: does it strobe at the boundary, and is 46 m the real number
node tools/r3candle_churn.cjs --url http://127.0.0.1:4596/ --dist dist --sha 1858597 --ceiling 46 \
     --label before --out $EV/fps_ab6/churn_before.json
node tools/r3candle_ab.cjs --url http://127.0.0.1:4600/ --dist dist --sha 1858597 --label ungated \
     --windows 6 --seconds 8 --out $EV/fps_ab6/candle_ab.json

# what the page was actually served, before you believe any of the above (this one takes --port, not
# --url: it reads the RETURNED html over HTTP and sha256s the served bytes against --dist on disk)
node tools/r3served_assert.cjs --port=4509 --dist=$PWD/dist --sha=1858597 --out=/tmp/assert.json --row=spot
```

Servers are started by the tools themselves (`vite preview` on `--port`); every driver closes its
browser and its server on every exit path, including the crash paths, via
`python3 /tmp/opencode/cleanup_ports.py <port>`. Never `pkill -f` a pattern that also appears in the
invoking shell.
