# combat-feel-abilities lane evidence — floating combat numbers (reviewer gate c)

Artifact: lane head `4dec7c7`, served bundle `index-B8vD_F7N.js` (asserted out of the returned
HTML before measuring; page stamp `window.__northshire.build === '4dec7c7'`).
Both frames come from the SAME build, one URL flag apart (`?text=off` vs default), so this is an
A/B of one artifact, not two builds.

`driver.cjs <served-url> <out-dir> [sim-offset]` runs both arms through an identical scripted
sequence (nearest kobold → teleport 2.2 m → aim → settle until player + camera stop moving → HP
forced to max → one scripted 17 crit through `EnemySystem.damage` → shoot at a fixed SIM offset
after the hit) and prints a state fingerprint per frame plus the deltas between arms.

Measured on this pair (host load average 126, so pairing is by simulation time, not wall clock):

| fingerprint | off (`?text=off`) | on (default) |
|---|---|---|
| numbers on screen | none | `17\|crit op=0.78 @754,212`, `11\|player op=0.78 @331,138` |
| camYaw / camPitch / camDist | 0.785 / 0.200 / 7.40 | 0.785 / 0.200 / 7.40 (Δ 0 / 0 / 0) |
| player XZ | (2.50, −40.40) | (2.50, −40.40) (Δ 0.000) |
| sim offset at shutter | 0.483 s | 0.400 s (Δ 0.07 s) |
| mob HP at shutter | 35 | 37 |
| console / page errors | 0 | 0 |

Camera POSITION differs by 2.50 units even though yaw/pitch/dist are identical — that is the
camera lane's collision follow resolving against different geometry, it is not this lane's
output and I am not claiming it. Mob HP differs by 2 because the mob's own swing landed in the
0.07 s between shutters.

Falsifiable check for anyone: `node driver.cjs http://127.0.0.1:<port>/ /tmp/out 0.40` prints
`comparable.offNumbers: []` and `comparable.onNumbers` containing an entry starting `17|crit`,
with `camYawDelta`, `camPitchDelta`, `camDistDelta`, `playerXZDelta` all `0`.

## Variety A/B: origin/main vs the lane (two artifacts, one pose)

`driver_variety.cjs <out-dir> <main-url> <lane-url>` runs an identical scripted sequence on both
builds (nearest kobold → settle → HP forced full → `damage(21, crit)` → `damage(33)` on a 4-HP
neighbour → bus `combat.playerHit` 13 → real Bandage) and shoots at a fixed SIM offset. Fingerprint
of this pair: camYaw 0.785 / camPitch 0.200 / camDist 7.40 and player XZ (1.70, −41.20) **identical**
on both arms, sim offset 0.533 vs 0.567, 0 console errors both arms, 0 page errors.
Numbers are read out of the DOM with computed style, so colour and size are measurements, not looks:

| beat | main `0bb2929` (`index-BDOB9wiO.js`) | lane `ee5dd72` (`index-lNyQJ9r7.js`) |
|---|---|---|
| crit, 21 on full health | `21` gold **21px** | `21` gold **22px** + pop/tilt + CSS `!` |
| one-shot, 33 killing a 4-HP mob | `33` **white 15px `.player`** — visually an ordinary swing | `33` **amber 26px `.overkill`** + `!!` + tilt −6° |
| XP over the corpse | `+35 XP` 12.5px green | `+35 XP` 12.5px green (**parity kept**) |
| damage taken, 13 | `13` red 15px at head +2.1 | `13` red 15px at head +1.7 |
| Bandage on a hero at 87/100 | `+30` — the literal main prints even though only 13 was absorbed | **`+13` green 18px `.heal`** — the amount actually healed |
| readability at one spot | overkill `33` at (667,207) and `+35 XP` at (681,208): **14 px apart, same line, they collide in-frame** | overkill `33` at (671,179) vs XP at (666,208): **29 px of vertical stack**, both legible |

Two honest limits on this pair. (1) It is a two-artifact comparison, not a one-artifact A/B, because
main has no variety to switch off; the single-artifact seam is the `?text=off` pair at the top of
this file. (2) `taken`/`heal` are anchored on the hero, and where the hero is out of frame those two
numbers are dropped by the pooled renderer on BOTH builds (measured at the same kobold: head anchor
`screenPos` x=9669) — that is the shipped gap the Director assigned to this lane, being fixed on top
of `ee5dd72`, and it is why this pair was captured at a pose where the hero is in frame (anchor x=737).

Harness note, not a gameplay path: `gm.damagePlayer(v)` (src/ui/Runtime.ts:470) calls
`Combat.onPlayerHit()` **directly**, which on main also drew the red number and on this head does
not, because the number now hangs off the `combat.playerHit` event that only `Enemy.ts:276` emits.
Gameplay is unaffected (a real mob bite always goes through the event, verified by this driver's
`13|taken` row on both arms), but any QA script that hurts the player through the GM seam should
emit `combat.playerHit` instead of calling the consumer, or it will read a missing number that a
player would have seen.

## GM seam: `gm.damagePlayer` now emits the event (Director ruling, 2026-12-06)

`driver_gm_seam.cjs <url> <out-dir> <tag>` boots, settles beside a live kobold, installs a bus
`sfx` tap, calls `gm.damagePlayer(12)` once and reads the result at a fixed sim offset.

| readout | before (`ee5dd72`, `index-lNyQJ9r7.js`) | after (`ba65e55`, `index-DAkGfTi1.js`) |
|---|---|---|
| HP | 100 → 88 (ret 88) | 100 → 88 (ret 88) — **the same single 12, no double-fire** |
| floating number | `floats: []` | `12\|floater taken\|15px\|rgb(224, 90, 78)` |
| HUD vignette class | `vignette hidden` | `vignette hidden red flash` |
| bus sfx | `hit_taken` | `hit_taken` |
| console / page errors | 0 | 0 |

Honest limits: the vignette animation is 0.16 s (`vignette-flash` in vfx.css) and the shutter sits
at +0.35 s sim, so the *class* is the durable proof and the frame does not catch the tinted pulse
(computed opacity reads 0 in both arms at that offset). And this pair is a behaviour-contract check,
not a same-pose visual A/B: the two frames sit at slightly different camera settle positions, which
is why the claim is the DOM readout above rather than the pictures. The number being in-frame in the
after shot is incidental to the pose, and the earlier hero-out-of-frame gap still applies.

## Game smoke on the merge candidate

`tools/gameplay_smoke.cjs http://127.0.0.1:4497/` against `d0ded94` (served `index-BuA5QOT-.js`,
asserted out of the returned HTML before measuring):
**88/88 ADMISSIBLE checks passed, 0 FAILED, 0 console errors, 2 UNMEASURABLE** (90 rows registered in this run; `admissible = pass + fail` by tools/gameplay_smoke.cjs, so UNMEASURABLE is excluded from BOTH sides of the slash and the denominator moves with the rows a run can answer) — the two
UNMEASURABLE rows are `game still running smoothly` (needs a low-load sandbox to adjudicate) and
`levelling up resupplies Bandage charges to the table capacity (H-10)` (host cannot supply the
measurement). They are not counted either way.

Context I owe in writing: two runs on the earlier GM-seam head `ba65e55` came back 81/87 with the
corpse/loot family failing, and I did not know whether my commit caused it. It did not, and the
proof is at premise level rather than tone: `git diff ee5dd72..ba65e55 -- src` is exactly two files
(`Runtime.ts`'s `damagePlayer` body and a type comment in `types.ts`), and `grep` finds **zero**
`damagePlayer` callers in `tools/gameplay_smoke.cjs`, so that code path never executes under the
instrument. The counterbalanced swap-port pair I queued to measure the noise died on
`ERR_CONNECTION_REFUSED` when the loopback servers went down with their parent shells — the qa
fleet's runner-death family — and this clean 88/88 run on the merged content is the row I am
standing on. Lesson recorded: serve with a parent that outlives the shell call, or in Daytona.

Denominator, spelled out because a moving slash turns two true numbers into a false comparison:
`tools/gameplay_smoke.cjs` prints `pass / (pass + fail)`, never `total - unmeasurable`, so
UNMEASURABLE rows leave both sides. Registered rows by run, taken from the row-name sets rather
than the printed fraction: `4dec7c7` 88 registered (84 pass / 3 fail / 1 unmeasurable, slash 84/87),
`ee5dd72` 88 registered (85 / 2 / 1, slash 85/87), `d0ded94` 90 registered (88 / 0 / 2, slash 88/88).
The two extra rows in the last run are both H-10 Bandage-resupply rows (`turning a quest in ...`
which passed, `levelling up ...` which came back unmeasurable); no row disappeared. So 88/88 and
81/87 are NOT comparable fractions — the failing row NAMES are the instrument, which is why every
smoke claim in this file quotes names. Trap for anyone re-deriving counts with grep: the tool also
prints summary lines starting `FAILED:` and `UNMEASURABLE (not counted either way)`, so `grep -c
^FAIL` and `grep -c ^UNMEASURABLE` each read one higher than the true row count.

## Hero-anchor clamp: live follow, measured (not a stale-number bug)

Invariant, falsifiable: on any frame where the hero head projects inside the 56 px view insets, a
live `taken`/`heal` node sits on it; the clamp is a pure function of THAT frame's projection and is
rewritten every `FloatingText.update()` pass, so a number never sticks at the edge. Measured on the
shipped artifact (`index-BuA5QOT-.js`, `clamp_sameturn.cjs`, all reads inside one synchronous turn
so the camera cannot change between the projection read and the node read):

| sample | hero head projection | number `style.left` | gap |
|---|---|---|---|
| same turn as the emit | (743, 207) | 732.9 px | ~11 px = half the width of `11`, the glyph centre is on the head |
| +1 rAF | (289, 127) | 277.5 px | rides it |
| +0.45 s sim | (106, 411) | 82.2 px | rides it |

Why I had believed the opposite: an earlier sample showed a clamped `left: 56` beside a head
projection that read on-screen. Both numbers were true and taken at different camera states — the
third row above is the proof, because the camera is still swinging 0.45 s after my own "player and
camera stopped moving" settle test passed. Settle tests that watch player XZ and camera height are
not enough; they have to watch `camYaw` and even then the turn outlasts them. So the stale-edge
window is one render frame after the head re-enters, and the only nonzero duration is the camera
settle BEFORE re-entry (~0.4-0.5 s at these poses, against `taken` life 1.35 s and `heal` 1.95 s).

## Gear layer acceptance, measured by the orchestrator (`driver_gear_accept.cjs`)

One artifact (`index-CPSd6bja.js`, page stamp `8252693`, the same tree rebuilt post-commit as
`index-wt-cuTvE.js` stamped `39ba5c0`), two arms `?gear=off` vs default, six real items from
`src/data/items.ts` added to the bag and equipped through `game.__gear.equip(...)`:

| readout | `?gear=off` | kit on |
|---|---|---|
| `combat.swingDamage()` min of 20 | **9** | **11** (exactly +2) |
| `__feel.equips` | 0 | **6**, every `equip()` returned true |
| HP after 10 × `combat.playerHit` of 5 | 100 → **50** | 100 → **59** (41 taken) |
| visible meshes under `player.object3d` | 8 | 10 |
| `game.__gear` present | false | true |
| `__feel.layersDown` / console errors | `[]` / 0 | `[]` / 0 |

The armour row is arithmetic, not a vibe: my six items carry 12 armour between them and
`50 × (1 − 12/(12+60)) = 41.7`, measured 41. The child's 29-HP figure is the same curve with a
44-armour kit. What the frames show (my own crop, `gear_off_39ba5c0.jpg` / `gear_on_39ba5c0.jpg`)
is a crested helm and a sword at the hand appearing with the kit on; the pauldrons are in BOTH
frames because the shipped base avatar already wears "steel pauldrons with gold rims"
(`src/entities/builders/Human.ts:338`), so a hero who starts in Stormwind mail gains less visible
kit than a naked one. My +2 mesh count is a delta under the avatar root; the layer's own five
groups are named `gear:<visual>` and the child measures 5 draw calls / 756 triangles with the
hide-one-at-a-time method, which is the better instrument.

## Juice layer acceptance, measured by the orchestrator (`driver_juice_accept.cjs`)

One artifact (`index-C3rKbZDl.js`, page stamp `9849dc2` both arms), a real 6.3 s auto-attack fight
against a kobold with the target set through the game's own `combat.setTarget`, counters sampled
once per sim second:

| counter | `?juice=off` | default |
|---|---|---|
| `juiceOn` | **false** | true |
| telegraph events | 0 | **3** |
| impacts | 0 | **3** |
| trail samples (peak) | 0 | **6** |
| camera punches | 0 | **3** |
| floating numbers (`popups`) | 6 | 6 (text layer unaffected) |
| `layersDown` / console+page errors | `[]` / 0 | `[]` / 0 |

Honest limit: my window is 6 sim seconds of auto-attack with no ability press, so `casts` reads 0
on both arms — the child's scripted fight reports casts 23, impacts 43, telegraphs 78, trail 26,
which is the same behaviour at a longer window, not a contradiction.

## Full-lane smoke spread, and why the corpse trio is not this lane's

Three runs of `tools/gameplay_smoke.cjs` on `9849dc2` / `index-C3rKbZDl.js`, same host:
**84/87, 87/87, 87/87** admissible, 0 console errors in all three, 1 UNMEASURABLE (host fps).
The failing rows in the one bad run were `clicking a corpse opens the loot window`,
`loot window shows drops`, `loot lands in the bag or purse` — the fleet's known trio. The
discriminator is in the same log: `the kill left a clickable corpse` **passed** and
`E on a corpse opens the loot window` **passed**, i.e. the same corpse opened fine from the key and
failed from the click, so the pointer-pick step is what dropped, not the loot data (the bag was
`[]` because no window ever opened). That is the shape of the cross-lane pick bug the atmosphere
lane measured (`Raycaster.intersectObject(scene, true)` throwing `null matrixWorld` and returning
nothing), and this lane's two pointer-touching layers are clean by inspection: no `Raycaster` in
`src/gear/**`, and the juice layer never picks, it only reads bus events. Position also moved
between runs (corpse at 47.5,−38.8 in the failing run vs 49.4,−55.3 in the passing one), which is
what an obstruction-dependent pick failure looks like.

## `src/ui.css` merge arithmetic (for whoever hand-resolves it next)

Numbers and gear each append one hunk at EOF on a shared base, so the conflict resolves as
`base + numbersHunk + gearHunk`, each hunk individually brace-balanced. Editing out the three
conflict markers instead strands **two** closing braces (the `.floater.heal` rule and the
`gear-sated-warm` keyframes share the marker boundary), which the CSS pipeline will happily ship.
The resolution here asserts `count('{') === count('}')` per hunk rather than eyeballing it.

## Flag matrix: every A/B seam together, and the camera budget under each (`driver_flag_matrix.cjs`)

Five arms on one artifact (`index-C3rKbZDl.js`, stamp `9849dc2`), each a fresh page, booting the
game and emitting an over-budget punch (`pitch/yaw/roll` = 50 degrees) through the bus:

| arm | `juiceOn` | `punchMaxDeg` | `layersDown` | console+page errors |
|---|---|---|---|---|
| default | true | 2.0 | `[]` | 0 |
| `?text=off` | true | 2.0 | `[]` | 0 |
| `?gear=off` | true | 2.0 | `[]` | 0 |
| `?juice=off` | **false** | 2.0 | `[]` | 0 |
| all three off | **false** | 2.0 | `[]` | 0 |

So all three seams coexist, the all-off arm boots and plays, and the punch clamp holds at 2 degrees
per axis no matter which layers are switched off. Camera `position` moved 0.069 m across the two
sampled frames in every arm — that is the follow rig settling, and it is the same in the all-off
arm, which is the point: the lane's punch writes quaternion only, never position.

Disclosed because it is the kind of error that fakes a result: my first version of this driver built
its URL as `...?nosave=1&tier=low` + `?juice=off`, a second `?` in the query string, so no flag ever
parsed and all five arms reported `juiceOn: true`. The fix is `c.replace('?', '&')`; the table above
is the re-run. An A/B whose "off" arm silently ran the "on" code is exactly the false pass the pool
class of bugs is made of.

## Crit beat and the hitstop zero: what is live, and why one counter stays 0 here

`driver_crit_beat.cjs` on `index-C3rKbZDl.js` (stamp `9849dc2`), onekobold, a non-crit then a crit
through `enemies.damage(...)` — the same entry a player swing uses, no faked bus:

| counter | before | after a non-crit + a crit |
|---|---|---|
| `__feel.crits` | 0 | **1** |
| `__feel.popups` | 0 | **2** |
| `__feel.punches` | 0 | **1** (a crit punches, a plain hit does not) |
| crit glyph colour | — | `24 : rgb(255, 209, 0)` = `--gold-bright`, read from computed style |
| `__feel.hitStops` | 0 | 0 |

`hitStops` staying 0 is the seam working, not a dead seam: `Game.requestHitStop` **refuses to start
when the frame is already long** (`src/core/Game.ts:337`), and this host's frames during that probe
were 37 ms, 1598 ms, 16 ms, 18 ms, 256 ms. A freeze inserted into a 1.6 s frame is a hitch, not a
beat, so the guard declines it. The juice child independently traced the same refusal at runtime and
called it correct. On a real GPU the guard passes and the same emit lands; the counter being 0 on
SwiftShader is disclosed rather than presented as a pass, and it is the reason the lane does not
claim hitstop as measured evidence — the punch, the gold crit, and the number are what is measured.

## Verifying the Director's merge tree itself (`driver_merge_tree_accept.cjs`)

The Director rehearsed my lane into main (`fcaf40b`, main parent `a418de3`), it rode a push by
accident, and it was reverted the same wake. The restoration is a replay of that tree, and that tree
contains hand resolutions nobody had run — so I checked the artifact I would be living in, not my own
tip. Built in a scratch worktree: `npx tsc --noEmit` exit 0, build green to `index-CEVLDmnm.js`
(1,232 kB with main's newer content), boot `ready=true std 0.134203 errors []`, page stamp `fcaf40b`.

The resolution I cared about is the one inside my lane's numbers: `healing_aid` keeps main's
rank-bonus amount but computes it as the lane's `healed` (the HP actually absorbed). Same probe run
against both trees:

| probe | lane head `index-C3rKbZDl.js` | merge tree `index-CEVLDmnm.js` |
|---|---|---|
| bandage at 100/100 | `used=true`, HP +0, **no number printed** | identical |
| bandage at 40/100 | HP **40 → 76 (+36)**, prints `+36` in `rgb(91, 224, 122)` | identical |
| `abilityRankBonus.healing_aid` | field does not exist yet (pre-merge main content) | **present, 0** at level 1 |
| crit through `enemies.damage` | crits 1, punches 1, `24:rgb(255, 209, 0)` | identical |
| gear API / `juiceOn` / `layersDown` / pool / idle class | true / true / `[]` / 40 / `f-slot` | identical |

At rank bonus 0 the merged pair of lines produces byte-for-byte the same player-visible output as my
lane, and when ranks exist the bonus lands in the HP change and the printed number together (that is
two lines of arithmetic I read, not a claim). The full-health row is the honesty check the reviewer
asked for: a bandage that absorbs nothing prints nothing.

Two notes on method. (1) My first wounded run reported `used=false`: case A had just consumed the
12 s bandage cooldown. That was my harness, and the fix is to clear `cds`/`gcd` between cases while
leaving the amount math alone — worth writing down because a cooldown-confused probe silently
reports "the heal number is missing", which is exactly a P1-shaped false alarm. (2) `punches` read 0
in the same 2-frame window on BOTH trees, which is why the control arm matters: the same probe on my
own lane showed 0, so it was the window, and with a 12-frame sample both trees report `punches 1`.

Why the replay is safe against current main: `git diff --stat a418de3..origin/main` is two files,
`docs/BASELINE_DIRECTOR_CHECK.md` and `tools/merge_gate.cjs`, **zero `src/`**. And per the fleet's
rule 21, ancestry now lies about this lane (the landed-then-reverted merge keeps `d0ded94` an
ancestor of main while the content is gone), so post-replay merge verification must be a content
grep — `git grep -c combatText src/` / `__feel` at the new tip — not `merge-base --is-ancestor`.

## Known shipped defect: the "wearable" tick flickers (`driver_tick_coverage.cjs`)

The bag affordance is `.bag-slot.gearable`, a class `GearSystem.syncBagHints` adds. Sampled every
500 ms for 4 s with six equippable items in the bag, counting cells carrying the class:

| artifact | `ticked` over 8 samples | fraction lit |
|---|---|---|
| lane head `index-C3rKbZDl.js` (stamp `9849dc2`) | `0 6 0 0 6 0 0 6` | 3 / 8 |
| Director merge tree `index-CEVLDmnm.js` (stamp `fcaf40b`) | `0 6 0 0 6 0 0 0` | 2 / 8 |

Mechanism, from the child's own follow-up (`f075990`, on `ccaf-gear`, NOT in this lane or the merge
tree): `Hud.renderBagSlots` wipes and rewrites the cells and assigns `className`, so a slow poll
re-draws the tick less often than it loses it. The child's fix is a `MutationObserver` scoped to
`#bag-bar` with the clock demoted to a retry.

So: the right-click-to-equip **function** works (six `equip()` calls returned true, swing damage and
armour changed accordingly, both arms measured above), while its **affordance** is lit roughly a
third of the time. I am reporting that as a defect my lane ships rather than letting the merge
message imply "5 wearables, tick marks them", and I will merge `f075990` as its own verified layer
after the current merge lands, with a content check that the class survives a bag repaint.

## Shipped: main tip `9c9fc0d`, verified by content and by booting main's own artifact

The Director replayed the merge at gate-(b) PASS. I did not inherit that; I checked main.

| check on `origin/main` = `9c9fc0d` | result |
|---|---|
| content grep (rule 21, not ancestry) | `combatText` 4 src files, `FeelHost` 8, `GearSystem` 2, `RibbonTrail` 2 |
| `is-ancestor 9c9fc0d`-style ancestry | YES and worthless — recorded so nobody re-uses it |
| `npx tsc --noEmit` | exit 0 |
| `npm run build` | green → `dist/assets/index-KSe5KmeO.js` (1,233 kB, main's content + the lane) |
| served bytes == `dist` | `cmp` identical |
| `tools/boot_check.cjs` | `ready=true std 0.13419 errors []` |
| in-page stamp | `9c9fc0d` (self-printed, no injected sha) |
| heal honesty on main | bandage at 100/100 prints NOTHING; at 40/100 gains exactly 36 and prints `+36` green; `abilityRankBonus.healing_aid` present, 0 |
| layers on main | `__gear` present, `juiceOn` true, `popups` 14, pool 40, idle class `f-slot`, `layersDown []`, 0 errors |

Open defect I still own after the close: the `.bag-slot.gearable` tick flicker (3/8 lit on the lane
artifact, 2/8 on the merge tree), fix is `f075990` on `ccaf-gear`, not yet in main. See the section
above; I am landing it as its own verified layer.

## Status correction, and a provenance correction I owe back

Closed statuses, verified rather than copied from the merge record:

| item | status | how I checked it |
|---|---|---|
| gearable tick flicker | **CLOSED on main** | `870a53d` and the merge `1204e19` are both ancestors of `origin/main`; `MutationObserver` present 3× in `src/gear/GearSystem.ts` at main tip. And re-measured on main's OWN freshly built artifact `index-uzElYZfk.js` (stamp `b2f86da`): `.bag-slot.gearable` lit `6 6 6 6 6 6 6 6` = 8 of 8 samples, boot `ready=true std 0.134198 errors []` |
| hitstop | recorded as an honest host limit, not a claim | `Game.requestHitStop` refuses on long frames; `__feel.hitStops` 0 here; wave-2 candidate on a real-GPU pass |
| corpse/loot pointer trio | routed, not mine | `tools/qa/probe_corpse_click.cjs` now in-tree at main; `9b07896` still NOT an ancestor of `origin/main` (verified NO), so it rides the loot lane's own gate |

**The provenance of the conflict-marker bug is not mine, and the record should say so.** The
Director's note traces the 4 marker lines in `tools/daytona/run_playtest.py` to my lane's internal
merge of the fleet branch. I scanned every commit that ever touched that file, on both sides:

```
9849dc2 0 markers PARSES     8514d93 0 markers PARSES     192d8cd 0 markers PARSES   <- my lane side
a418de3 0 markers PARSES                                  <- main side (fcaf40b's first parent)
b219587 0 markers PARSES     d0ded94 0 markers PARSES     4dec7c7 0 markers PARSES   <- fleet side + my fleet merge
fcaf40b 6 markers BROKEN      <- the merge commit itself
9c9fc0d 6 markers BROKEN      1204e19 6 markers BROKEN     <- rode the replay and the tick-fix merge
b2f86da 0 markers PARSES      <- restored
```

Both parents of `fcaf40b` parse with zero markers, and no commit on any side of the merge ever
carried marker text — so the markers were created **by the merge resolution**, in that one commit,
and then propagated. Practical consequence, which is the part worth keeping: a scan of a lane head
**cannot** catch this class of defect, because my head was clean at three separate shas. Only a scan
of the merge commit / the tree about to be push catches it. That is exactly what the new content-aware
`tools/merge_gate.cjs` does, so the fix is right; but the credited step ("the lane's scan-before-merge
caught it") is not the step that could have, and if the protocol keeps that wording the next lane will
scan its own clean head and believe it is covered.
