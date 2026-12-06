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

## Tick fix landed on main (`870a53d` on `feel-tick-fix`): the affordance is on 8 of 8 samples

Same probe, same pose, same six equippables, two artifacts, one variable:

| artifact | `.bag-slot.gearable` count over 8 samples at 500 ms | lit fraction |
|---|---|---|
| main `9c9fc0d` (`index-KSe5KmeO.js`) | `0 6 0 0 0 0 0 0` | 2 / 8 |
| `870a53d` (`index-Dg3gF1bG.js`) | `6 6 6 6 6 6 6 6` | **8 / 8** |

Mechanism and fix are the child's: `Hud.renderBagSlots` wipes and rewrites the cells and assigns
`className`, so the 2.5 Hz poll lost the class more often than it drew it; a `MutationObserver`
scoped to `#bag-bar` (class/`data-item` in the filter) draws it on the repaint itself, and the clock
is demoted to a retry for a bag bar that did not exist at `init`.

Nothing else moved, checked rather than assumed: `npx tsc --noEmit` exit 0; `npm run build` green;
`tools/boot_check.cjs` `ready=true std 0.134195 errors []`; and the gear acceptance pair on THIS
artifact reproduces the shipped pair exactly — `?gear=off` swing min-of-20 9 / `__feel.equips` 0 /
10x5 incoming costs 50 HP / no `__gear` API, default swing 11 / equips 6 / costs 59 HP / API present,
`layersDown []` and 0 console errors on both arms.

### Smoke spread on `870a53d`, quoted by row name (denominators shift between runs)

| run | result | failing rows |
|---|---|---|
| 1 | 87 of 91 admissible, 0 console errors | `tooltip names the creature`, `clicking a corpse opens the loot window`, `loot window shows drops`, `loot lands in the bag or purse` — while `E on a corpse opens the loot window` and `the kill left a clickable corpse` PASSED |
| 2 | 90 of 91 admissible, 0 console errors | `no sight-aggro mob stands within a same-kind neighbour sight + melee radius (P1 spacing)`; every pointer row PASSED |

Two runs of the same artifact fail different rows, and the pointer rows that failed in run 1 all pass
in run 2, so they are not this commit. The gear child's instrumented probe independently shows the
same click path working on its own artifact (click lands on `CANVAS#game`, `Combat.pick` returns the
corpse, `Loot.openLoot` fires, window opens) and it recorded the trio failing 2/2 on one port and
passing on another with byte-identical served files. My reading, stated as mine: pointer-pick flake
under host load, and I am not claiming a fix or an attribution beyond what the read-backs show.

## Phantom light closed: the level-up PointLight is hidden at rest (`de4d18c`, branch `vfx-phantom-light`)

The loot lane's Abbey-pose light census found `LevelUpFx`'s `PointLight(questGold, 0, 26, 1.7)` sitting
VISIBLE at intensity 0 in every pose on both arms: it lights nothing and still joins every material's
light loop, because three.js compiles on visibility, not brightness. Fix is four lines — invisible at
construction, visible only inside the `LIGHT` pulse window, hidden by the same pass that fades the
pillar, hidden by `clear()` — plus rewriting the two comments that defended the old shape.

Measured pair, one variable, **served bundle name asserted out of each arm's own HTML before any
reading** (the two arms are different trees: `index-NJOHoQDV.js` vs `index-DfYiL734.js`, and a
source grep of `this.light.visible = false` returns 0 in the baseline tree and 4 in the fix tree):

| Abbey plaza (`teleport(0,22)`, `aimAt(0,-2)`, `?tier=full` so `lowFx` is false and the light is mounted at all) | baseline `ea8538e` | fix `de4d18c` |
|---|---|---|
| visible lights at rest | 7 | **6** |
| gold phantom at rest | **1** | **0** |
| visible lights during a triggered `levelup` | 7 | 7 |
| gold phantom during the burst | 1 (intensity peak 18.83) | 1 (**intensity peak 18.83**) |
| programs at rest → first burst | 33 → 35 (+2) | 33 → **54** (+21) |
| second burst, same page | +0 programs, worst frame 346 ms | **+0 programs**, worst frame 408 ms |
| visible lights after the burst expires | 7 (back in the loop for good) | **6 and stays** |
| boot | `ready=true` | `ready=true std 0.134189 errors []` |
| smoke | (lane rows) | **91 of 91 admissible** (pre-rebase artifact), **90 of 91** (rebased artifact) — 0 console errors in both |

So the census row is exactly what was asked (1 → 0 at rest, 1 during a real burst triggered through the
`levelup` bus event, the light's own peak intensity unchanged), and the cost the original comment was
afraid of is real but **paid once**: the first burst compiles 21 programs here, the second compiles
none and its worst frame is within noise of baseline's. On this box those 21 compiles land as one
long frame (2.7 s of SwiftShader); the reasonable inference is ms-scale on a real GPU, and I label
that inference as an inference.

Two honesty notes. (1) Draw calls are not a usable discriminator on this instrument: at the same pose
I read 577, 607, 611, 618, 623 and 808 across runs of both builds, so the acceptance is the census
read, not a draw-call claim — lights are uniforms, they never add draw calls anyway. (2) My first
"pair" was invalid and I caught it after the fact: I had two `http.server`s pointed at the **same
`dist` directory**, so when the fix rebuild replaced it, the "baseline" arm was silently serving the
fixed bundle and both arms produced identical numbers. That is why every driver in this section prints
`servedBundle` read from the served HTML. Screenshot pair committed
(`levelup_rest_*` / `levelup_burst_*`); the burst frames are at different animation phases because
frames land at different sim times on this box, so they prove the burst still fires, not pixel
identity — the identity claim lives in the intensity and light-count readbacks.

The one row the rebased run failed, `no sight-aggro mob stands within a same-kind neighbour sight +
melee radius (P1 spacing)`, is spawn-dependent and unrelated to a light: it is the same row that failed
one of my two `feel-tick-fix` runs earlier tonight (which passed 90/91 on the other), and it passes on
this artifact in the pre-rebase run.

## Escape gets one owner: the topmost window closes, Options is the fallback (`5256657`, branch `ui-escape-precedence`)

**The bug, measured on `origin/main` (`index-Djvl0WZv.js`):** one Escape with a merchant window open
opened the Options window **on top of it and left the merchant window open** — `trade=open
esc-menu=open dialogue=open`. A player could not dismiss a merchant/dialogue/bag/quest-log/map window
with Escape at all, only with its ✕ or by walking away.

**Mechanism, exactly as the UI lane found it:** `Input.pressed(code)` with no owner tag is
destructive — *"the first reader wins and everyone else starves"* (`src/core/Input.ts`) — and
`Hud.update` (registered before every other UI system) took Escape that way, so `Trade.ts`'s
*correctly-tagged* `pressed('Escape','trade')` never saw the key. The contract at `Input.ts:11-16`
named this as a follow-up and nobody did it.

**The fix is the contract's own medicine, plus one decision-maker.** `src/ui/EscapeRouter.ts` is now
Escape's single owner: it **peeks** (`peekPressed`, non-destructive) so the choice happens before
anybody acts, closes the topmost open window in one stated order
(trade > dialogue > loot > quest log > map > bag), falls back to `Hud.toggleMenu()` when nothing is
open, then consumes the press so a window that grows its own Escape read later cannot double-act on a
spent key. It is registered ahead of every UI system. `Hud` and `Dialogue` no longer read Escape at
all and `Trade`'s tagged read is deleted with a comment pointing at the router, so there is one place
that decides.

**Defect-class sweep (every exec path, not just the one that was reported):** baseline had **12
untagged `pressed()` call sites**; the fix tree has **11 tagged and exactly one untagged read left in
all of `src/` — `EscapeRouter.ts:62`, the router's own consume** (machine-counted with a script that
parses every `.pressed(...)` argument in `src/**/*.ts`, not eyeballed). Combat keeps
`Tab`/ability-digit/`KeyE`/`KeyF`, loot `KeyB`, avatar `Space`, chat `Enter`, hud `KeyH`, quest log
`KeyL`, big map `KeyM`; the three Escape reads — `Hud`, `Dialogue`, and `Trade`'s now-redundant tagged
one — are deleted, each leaving a comment pointing at the router. `Input.ts`'s ROUTING RULE comment
now records the follow-up as done instead of naming it as owed. One honest scope limit: the new tags
are behaviour-neutral — every pre-existing untagged read except Escape's had exactly one real
consumer, so nothing else was starving. Which is why smoke moves by exactly the rows below, and why
the real risk in this change was never the tags, it was the policy.

**Measured pair, one variable, served bundle asserted out of each arm's own HTML:**

| gesture entered the way a player enters it (real click on a projected NPC) | baseline `faf182a` `index-Djvl0WZv.js` | fix `5256657` `index-eiI1dAy1.js` |
|---|---|---|
| bare world, one Escape | Options opens | Options opens |
| Options open, one Escape | Options closes | Options closes |
| merchant window open (dialogue open behind it), one Escape | **trade=open, esc-menu=open** | **trade=closed, esc-menu=closed** |
| dialogue open, one Escape | dialogue=open, esc-menu=open | dialogue=closed, esc-menu=closed |
| bag open, one Escape | bag=open, esc-menu=open | bag=closed, esc-menu=closed |
| two windows (bag + quest log), one Escape | quest-log open → esc-menu opens, bag stays | quest-log closes, **bag stays open** (topmost only) |
| `panel_anchor_probe.cjs` flipped row | **FAIL** | **PASS**, 32/32 |
| boot | `ready=true` | `ready=true std 0.134199 errors []` |
| smoke | 91/91 admissible, 0 errors | 92/92 admissible, 0 errors (after the harness fix below) |

`tools/panel_anchor_probe.cjs`'s pinned row is flipped from asserting the double-open to asserting the
fixed behaviour, and the ✕-click teardown keeps its loop but its comment now says *why it stays*: one
Escape closes one window by design, and that sweep has to clear two or three at a time.

**The one thing I got a red row out of, disclosed rather than smoothed:** my first smoke run on the
fix failed `Escape opens the menu` and then died clicking `#esc-menu #menu-mute`. Cause: the harness
opens the bag with `B` earlier and never closes it, so under the new precedence Escape closed the bag
instead of opening Options — the fix behaving as specified, against a row written for the old blanket
behaviour. Baseline passes that same row *because* it is broken (Options opens, the bag is left
behind). I did not weaken the policy to keep the row green; I made the harness state explicit — it now
dismisses the bag with the bag's own key and asserts `the Esc-menu section starts from a bare world`
before pressing Escape. That is the 92nd row: the section asserts the state it assumes, instead of
assuming it.

Isolated repro of both sides of that, same script on both arms (`esc_chatfocus.cjs`): with nothing
open, Escape opens Options on **both** builds (`menu:true`), so the red was never "Escape stopped
working" — it was precedence, which is the whole point of the change.

The same gesture, one frame each, hash-asserted (`driver_escape_frames.cjs`): after one Escape the
baseline (`index-Djvl0WZv.js`) reports `dialogue + esc-menu + trade-window` **all three open** — that
is `escape_merchant_before_after_base_faf182a_after.jpg`, the picture a player actually gets — while
the fix (`index-eiI1dAy1.js`) reports only `dialogue`, the merchant window dismissed and the menu never
opened (`..._fix_5256657_after.jpg`). The `_before` frames show the same merchant window on both arms,
so the pair differs by the key press and nothing else.

**One instrument fact worth carrying forward:** the commit stamp is inlined into the bundle, so the
artifact hash is *not* a pure hash of the code — re-measuring at the evidence commit produced
`index-FPOkclm2.js` (stamp `8716c71`) where the measured pair was taken on `index-eiI1dAy1.js` (stamp
`5256657`), sources identical. That new artifact is re-run, not assumed: boot `ready=true std 0.134196
errors []`, and all six gesture rows reproduce (bare → Options opens, second press closes it,
merchant / dialogue / bag each close, two windows → topmost closes and the bag stays). This is also why
the two arms' `stamp` fields can agree while their bundles differ, which is what bit me on the phantom
light: bundle name and stamp together are the identity, neither alone.

### Correction to my own census instrument: a settle is a predicate, never a timeout (`feel-census-settle`)

Re-verifying the phantom light on main's own artifact (`index-BKvblor.js`, stamp `2a7e99a`) the
committed `driver_light_census.cjs` printed `gold_phantom_counted_settled: 1` with
`phantomIntensity: 16.76` — apparently contradicting the row above it. Neither the fix nor the headline
claim was wrong; the **sampling site** was. `Game.ts:198` clamps the step
(`dt = Math.min(0.1, raw)`), so `LevelUpFx`'s 2.3 s effect advances in ≤0.1 s pieces and needs ~23
*frames* to expire, while this box draws one frame every 1–3.6 s under SwiftShader. The burst window the
driver measures is 1.2 s of wall time, so its "after" read landed deep inside a pulse that is still, in
game time, barely past its peak. My first correction — wait a fixed 2.8 s — failed the same way and
caught the light at intensity 3.22, decaying but alive; that is the same mistake twice, and it is the
mistake this fleet already paid for once with `camYaw`: **a settle must be a predicate on state.**

The driver now reads the in-window state under its own honest name (`during`), then
`waitForFunction(light.visible === false)` with a 90 s budget and reports
`settledByPredicate` + `settleWallMs`, so a scene that never settles says so instead of printing a
number that looks like one. Measured that way on main: rest 6 counted lights with the gold phantom
**0**, burst 7 counted with the phantom visible and peak intensity **18.83**, settled (predicate met in
**5274 ms** of wall time for 2.3 s of game time) back to 6 counted, phantom invisible, intensity **0**,
programs 54, 0 console errors — which is the table above, now backed by a row that can actually observe
it. `light_census_main_2a7e99a.json` is that run.

### `wait_sig_proof.cjs` — the citable home of the arg-slot proof (branch `feel-evidence-waitsig`)

`wait_sig_proof.cjs` in this directory is the acceptance artifact for the fleet's `settledWait` helper
(`tools/daytona/qa_fleet/probes.cjs` on `qa-review-daytona-fleet`): it proves that
`page.waitForFunction(fn, { timeout })` does **not** apply the timeout, because playwright's second
parameter is the *argument* slot, so a helper written that way hands every caller the 30 s default
no matter what ceiling it is passed. Run it with `node playtests/round3/combat-feel-abilities/wait_sig_proof.cjs`
(no args, no game, ~32 s: the wrong-slot arm is *supposed* to burn the full default). It prints one line:

    {"playwright_default_timeout_ms":30000,"ceiling_passed":1500,"options_in_arg_slot_ms":30012,"options_in_options_slot_ms":1504}

Read it as two orders of magnitude, not as fixed integers — the committed run above printed 30012/1504
and the run that raised the finding printed 30008/1505, and any rerun drifts by a few ms. The
discriminator is 30 s versus 1.5 s from the SAME requested 1.5 s ceiling; a claim that rests on the
exact digits would be its own wrong-unit trap.

Why it lives here: the fleet's preamble law (`qa_lib.py` in `143b18a`) ends
*"helper: probes.cjs settledWait()"*, so a law naming an instrument ships that instrument's state to
every lane that reads it — and the pointer's defect had to be provable by someone other than the person
who will fix it. It is the pre-landed acceptance test for the gate now written in the register: the fleet
branch does not merge until the arg-slot fix, the sweep, and a ceiling-proven row are **in the branch**.
The lane that found it kept the proof instead of lending it out of `/tmp`.

### The class came home: five arg-slot waits in this lane's own drivers (`feel-argslot-sweep`)

The repo sweep named by the fleet gate (`repo_argslot_sweep.cjs`, this directory) counts **127
`waitForFunction` calls over 227 tracked `.cjs`/`.js` files and 8 arg-slot offenders at `origin/main`.**
Three are intentional — the deliberately-wrong arms of the two `wait_sig_proof.cjs` fixtures — and the
other **five were mine**, one per driver, all in this directory: `driver.cjs:33`,
`driver_gm_seam.cjs:32`, `driver_light_census.cjs:26`, `driver_light_two_bursts.cjs:28`,
`driver_variety.cjs:34`, every one `waitForFunction(fn, { timeout: 40000|60000, polling: 250|200 })`
with the options sitting in playwright's ARG slot, so the ceiling and polling I wrote are inert and the
call actually runs on the 30 s default. The canonical Abbey scenario they were modelled on is clean —
this is the defect arriving by copy-paste, and `driver_light_census.cjs` carried both forms at once: the
settle wait I wrote correctly with an explicit `undefined`, and the pose-settle I copied wrong.

Every one of those five waits asks for 40-60 s on an instrument where a settle can take 5-6 s of
measured wall time and far more under load, so the practical failure was a **false
`never settled` at 30 s** — the same wrong-unit costume, this time in the lane that just wrote the law
about it. Fixed by inserting the explicit `undefined` argument in all five. The two instruments whose
rows this README cites were then re-run against a fresh build of `origin/main`
(`index-JtF-xMRb.js`, boot `ready=true std 0.134199 errors []`) and reproduce verbatim: census rest
`6 lights / gold 0`, burst `gold 1, peak intensity 18.83`, settled `predicate met in 5963 ms, 6 lights /
gold 0 / intensity 0`; two-burst `rest1 6/0 programs 33` → `rest2 7/1` → `rest3 6/0 programs 54`, served
bundle asserted out of the served HTML, 0 console errors. The fix cannot change a measurement — the
options were being ignored before and are honoured now — which is exactly why re-measuring was worth
doing anyway: it proves the claims survive their own instrument being repaired.

**The sweep's first number was a lie and the self-test is why the second one is not.** The first scanner
I wrote reported `0 offenders` over the tree that held 8, because after splitting the top-level arguments
it never pushed the *last* one — so every two-argument call, the exact shape of this defect, could never
be flagged. It was a clean false PASS. The committed tool therefore red-proves itself on every run
against `143b18a:tools/daytona/qa_fleet/probes.cjs`, the known-bad helper, and refuses to print a count
if that positive is not flagged. It sweeps the **working tree** by default (that is the state a merge
commit swallows; `--ref origin/main` for the ref, which still shows 8 until this lands) and exits non-zero
for any offender outside the fixtures.

### The gate I shipped failed on prose, and self-caught it by running it once on main (`feel-sweep-comment-skip`)

`repo_argslot_sweep.cjs` merged at `e23295c`, and the first thing worth doing with a new gate is running
it on the tree it is supposed to gate. It exited **1** on a functionally clean `main`, because one of the
hits it counted was the **doc comment on its own first line**, which describes the defect and therefore
contains the pattern. A gate that fails on prose is a gate people route around, so the scanner now blanks
full-line comments (`// …`, JSDoc ` * …`) before scanning. Known limit, written in the file: an inline
trailing comment or the pattern inside a template string still counts — that is a parser's job, not a
regex's.

Measured after the fix, on `origin/main`: **127 calls / 2 offenders / exit 0.** The composition is the
part worth recording, because it corrects a count in the register: the pre-calibration tool reported
**4** hits on main and the register read all four as "deliberate demo arms", but only two are executable
demo arms — `playtests/round3/combat-feel-abilities/wait_sig_proof.cjs:9` and
`tools/qa/wait_sig_proof.cjs:25`, which must contain the wrong-slot call or the proof has nothing to
demonstrate. The other two were **prose**: `repo_argslot_sweep.cjs:1` and
`wait_sig_proof.cjs:1`, both header comments describing the shape. So main carries zero real arg-slot
defects, two intentional executable demos (still reported, excluded from the exit code by path, and
counted nowhere as a pass), and it took a self-run of my own tool to tell those three categories apart.
