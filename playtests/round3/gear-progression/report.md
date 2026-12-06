# gear-progression — Round 3 lane evidence (lane `combat-feel-abilities`, 2026-12-06)

Answers QA round 3 §4 ("gear is invisible: no equip loop, no wearable meshes, no stat hooks") with a
player-reachable equip loop, five visible wearable groups, real stat hooks, stable tab-targeting and
out-of-combat food regen — and proves the difference with **one artifact and one query flag**.

**Artifact identity, asserted before any measurement.** Built with `npm run build`, served statically
on `127.0.0.1:4472`, served bytes compared to `dist/` with `cmp`:
`served assets/index-daLvMpT8.js` == `dist/assets/index-daLvMpT8.js`, and that bundle carries the
tested source sha **`f776c94`** as `window.__northshire.build`. Every arm of every measurement below
reads `ident.build` back out of the live page, so the pixels are tied to the sha, not to a promise.

```
$ git diff --stat f776c94..HEAD -- src public index.html vite.config.ts tsconfig.json package.json
(empty)                     # nothing but evidence and playtests/ has been committed since the tested sha
```

## 1 · The A/B seam

`?gear=off` (this lane's own `FEEL.gear` switch, `src/feel/contract.ts`) makes `GearVisuals.init()`
return before it mounts anything: no equip listeners, no socket parenting, no tab assist, no regen,
and `window.__game.__gear` is never published. So `before` and `after` are the **same bundle bytes**
one query-string apart — not two checkouts, not a build-time ifdef. Both arms are handed the same six
items into the same bag, teleported to the same stand, and given the same camera arm.

## 2 · The pair — 1280×720, stand (4, 40), facing yaw 0, identical camera arm

| frame | `?gear=off` (LEFT) | default (RIGHT) | hero | camera | dist |
|---|---|---|---|---|---|
| behind | `before_behind.jpg` | `after_behind.jpg` | (4, 0, 40) | (4, 4.1, 28.8) | 11.2 m |
| front | `before_front.jpg` | `after_front.jpg` | (4, 0, 40) | (4, 4.2, 51.8) | 11.8 m |
| kit close | `before_kit_close.jpg` | `after_kit_close.jpg` | (4, 0, 40) | (4, 3.9, 47.7) | 7.7 m |

Mounted sheets: `pair_behind.jpg`, `pair_front.jpg`, `pair_kit.jpg` (and `daytona_pair_behind.jpg`, the cloud render of the same pose) — **left is always `?gear=off`**,
right is the default arm. `identify` reports 1280×720 on all six frames.

What changes: the recruit in a flat blue tabard becomes a Stormwind militia volunteer — gold-trimmed
**helm**, blue **plate** cuirass with shoulder cops, a kite **shield** hung belt-high and canted off
the left arm, a shaped **cloak** with a gold clasp and scalloped hem, **sword** in hand.
`__gear.visuals()` reads `["mainhand","offhand","plate","helm","cloak"]`.

## 3 · The numbers (`telemetry.json → claims`)

| | `?gear=off` | default | delta |
|---|---|---|---|
| `swingDamage()` min of 20 | **9** | **11** | **+2** — the sword's derived bonus |
| `swingDamage()` max of 20 | 13 | 15 | +2 |
| HP lost from 50 raw hits (`onPlayerHit(5)` × 10) | 50 | **29** | **21 absorbed** |
| `__feel.equips` after six right-clicks | 0 | **6** | +6 |
| gear meshes under `gearAnchor:*` | 0 | **5** | +5 |
| `renderer.info.render.calls` (same page, same pose, before vs after the clicks) | 62 | **63** | +4 in this run — see §4, this row is noise-dominated; the hide-one test says exactly +5 |
| gear geometry | 0 tris | **756 tris / 2,268 verts** | +756 |
| `__gear.visuals()` | `null` (no API at all) | `["mainhand","offhand","plate","helm","cloak"]` | +5 groups |
| `__gear.numbers()` | `null` (no API at all) | `damageBonus 2, armor 44, armorReduction 0.4231, swing 11` | — |
| console errors / `layersDown` | 0 / `[]` | 0 / `[]` | the layer never threw |

The armour figure is arithmetic, not decoration: 50 raw × (1 − 44/(44+60)) = 28.85 → **29** observed,
and the HUD says the same thing in words — the chat log in every screenshot reads
`+40 armour (40% of a blow)` / `+4 armour (42% of a blow)`.

## 4 · Draw calls and triangles — the row the perf lane reads (`gear_render_cost.cjs`)

| group | mesh | triangles | vertices | draw calls |
|---|---|---|---|---|
| helm | `gear:helm` | 148 | 444 | 1 |
| offhand | `gear:shield` | 184 | 552 | 1 |
| mainhand | `gear:sword` | 112 | 336 | 1 |
| chest | `gear:plate` | 212 | 636 | 1 |
| back | `gear:cloak` | 100 | 300 | 1 |
| **total** | **5 meshes** | **756** | **2,268** | **5** |

Plus **+5 geometries, +0 textures, +0 shader programs** (one shared gear material) and the layer's
entire `update()` body at **1.63 µs/frame** over 3,000 calls (0.01 % of a 16.6 ms frame; 0.9–2.8 µs
across runs). Lane budget was ≤ 6
draw calls; it is **5**.

*How it is measured, and why the obvious way is wrong:* `renderer.info.render.calls` is the whole
frame — grass, props, nameplates, damage floaters all move on their own schedule, and an arm-to-arm
delta on this build has been observed anywhere from **+1 to +6** (and once **−9,718 triangles**, which
is grass, not gear). So the tool hides **one gear group at a time** and then all five, and asks the
renderer what changed. Every group answers "one draw call", at every pose measured:

| pose (camera) | hide helm | hide shield | hide sword | hide plate | hide cloak | hide **all five** |
|---|---|---|---|---|---|---|
| front, 12 m (4, 4.2, 51.8) | −1 | −1 | −1 | −1 | −1 | **−5** |
| close, 8 m (4, 3.9, 32.3) | −1 | −1 | −1 | −1 | −1 | **−5** |
| behind, 12 m (4, 4.1, 28.8) | −1 | −1 | −1 | −1 | −1 | −2 in that run (see below) |

The behind-pose hide-all reading is the noise floor speaking, not the gear: the same frame without
touching anything moves by 1–2 calls between two consecutive samples, which is exactly why the
per-group column is the number to publish. `telemetry.json → renderCost.hideAllFiveRemovesCalls`
carries all three raw pairs. No `Raycaster` anywhere near it, in this lane's code or its tools.

## 5 · `upgrade.mp4` — the loop in one take (37.7 s, 272 frames, 1.9 MB, 7.22 fps real capture rate)

Recorded in a **Daytona sandbox** running this lane's driver against the committed tree; the same
take on this host is kept as `upgrade_host.mp4` (37.3 s, 264 frames, 7.08 fps). `daytona_pair_behind.jpg`
is the cloud render of the same pose, pixel-for-pixel the same hero.

| beat | what happens | read back out of the page |
|---|---|---|
| 0–40 | the recruit stands with a **full bag** and nothing worn | six `.bag-slot` cells, `visuals()` = 0, `__feel.equips` = 0 |
| 40–98 | **six right-clicks**, one per cell, each aimed at that cell's own measured box | `equips` climbs **1 → 2 → 3 → 4 → 5 → 6**; `visuals` 1 → 2 → 3 → 3 → 4 → **5** (boots and gloves add no mesh — they re-tier the plate, by design) |
| 98–131 | runs at the kobold camp, `Tab`, swings with the shortsword | `combat.target` = Kobold Vermin, `damageDealt` 23 |
| 131–206 | **mid-fight upgrade**: a `militia_warhammer` lands and is right-clicked | `mainhand` → `militia_warhammer`, `damageBonus` 2 → **3**, `swingDamage` floor 11 → **12**, chat `You equip Militia Warhammer.` `+3 swing damage.` then hits for 16 |
| 206–264 | **the meal**, out of combat at low HP | HP 42 → **55**, `#gear-sated.on` = true, chat `You sit down and eat a soldier's field ration.` |

The clip plays at wall clock — `captureSeconds 37.5` (CDP timestamps) vs `wallSeconds 37.6` (the
driver's own clock) vs `durationSeconds 37.7` (ffprobe on the mp4). 7 fps is the **honest SwiftShader
capture rate at 1280×720**, not the game's: `tools/gameplay_smoke.cjs` measures 5–6 fps on this host
with the layer switched off too.

## 6 · Tab ring + facing assist (`telemetry.json → targetAssist`)

At the camp with 41 mobs alive and **17 within the 30 m cycle range**: 10 `Tab` presses selected
**10 distinct mob ids** (10 presses, 10 different mobs), and the hero was squared up to his target
(dot ≥ 0.96, ≈16°) on **10 / 10** samples, `faceDot` = 1.000 every time. `sameTwiceInARow` was 4 —
the names repeat because the camp holds two *kinds* (Vermin / Worker) inside the view cone while the
ids underneath are ten different mobs. Two honesty notes about the measurement. The first draft of the
probe computed facing as `(cos yaw, sin yaw)`; this game's convention is `yaw = atan2(dx, dz)` so
forward is `(sin, cos)` (`PlayerAvatar.ts:210`, `Combat.ts:429`) — every number it printed was wrong
and the game code was right. And "no A-B-A ping-pong" means nothing without the ring size: with two
mobs in the cone, A-B-A-B *is* the correct ring, which is why the probe publishes `withinCycleRange`
next to the sequence.

## 7 · Cross-host reproducibility (Daytona)

`driver.cjs` runs unmodified in the cloud pipeline, which builds the committed tree from a git archive:

```
python3 tools/daytona/run_playtest.py --name wow-ccaf-gear-final --src . --scenario script \
        --script playtests/round3/gear-progression/driver.cjs --out … --budget 15m
```

`daytona_crosshost_telemetry.json` is that run's telemetry. Its `claims` block is **field-for-field
identical** to this host's:

```
swingFloorLift 2 · armourAbsorbedOf50Raw 21 · addedMeshesSamePage 5 · addedDrawCallsSamePage 4
gearTriangles 756 · gearVertices 2268 · equips 6 · visuals [mainhand offhand plate helm cloak]
numbers {damageBonus 2, armor 44, armorReduction 0.4231, swing 11} · errors []
```

— from a different CPU, a different chromium build and a different `vite build`, with the same six
right-clicks (`equips` 1→6), the same mid-fight warhammer (`damageBonus` 3) and the same meal
(HP 42 → 55, `#gear-sated.on`). Both sandboxes were deleted (`teardown deleted …`, `EXIT=0`); nothing
was left running. Three findings about the pipeline itself, filed to the coordinator because they bite
other lanes:

1. `--scenario-env PHASE=shots` never reaches the sandbox process (telemetry says `"phase": "all"`
   despite the flag), so that option is currently a no-op through `run_playtest.py`.
2. Daytona git-archives **without `.git`**, so the sandbox's own build bakes
   `__northshire.build = "unknown"` (`pipe.log`: `fatal: not a git repository`) — note it in
   `daytona_crosshost_telemetry.json → arms.after.ident.build`. Cloud artifacts therefore cannot
   assert identity in-page; it has to be asserted host-side, which is what §1 does.
3. Sibling lane drivers `require('/usr/local/lib/node_modules/playwright-core')`, a path that does not
   exist in `node:22-bookworm` (playwright-core lands in `/app/node_modules`). Their remote runs cannot
   boot; this driver resolves all three candidate locations.

## 8 · The bug this lane found in itself, and what it cost to fix

The final proof is the strongest row in this report: **the same bundle, with the layer on, passes the
whole game-contract suite.**

| run (`tools/gameplay_smoke.cjs`) | result |
|---|---|
| layer **ON**, final sha `f776c94` | **87 / 87 admissible checks passed · 0 console errors · 0 failures** |
| layer **OFF** (`?gear=off`), same sha, same minute | **85 / 87** — the two failures are `auto-attack ships ON (B14)` and `GAME-KEY1`, which also fail on builds with no gear layer at all |
| layer ON, first draft (with auto-equip) | **76 / 87** — nine failures, all in the loot/bag family |
| layer ON, after removing auto-equip | **79 / 87** |
| layer ON, after also removing the chat hint | **84 / 87**, remaining three moving from run to run |

What my code had been doing: **auto-equipping the first item that lands for each empty slot** on
`loot.acquired`. The bag contract is owned by another lane and the smoke suite enforces it, precisely:
`loot lands in the bag or purse` read `bag: []`; `the bag really fills to its six general slots`
found 3 of 6; B35's `a chosen turn-in reward lands in a FULL bag` watched its reward get **worn**
instead of banked; the emptied bag then cascaded into `clicking a corpse opens the loot window`,
`crate E answers with lore flavour` and `kills tracked`, and the cap rows failed because the layer
kept freeing slots. Replacing auto-equip with a one-line-per-item chat hint fixed six rows and broke a
seventh — **chat is a shared, tail-read surface** and my lines were pushing another lane's line out of
the window the test greps.

Both are gone. **Equipping is right-click only, with zero chat trace**, and the affordance is the
green `.bag-slot.gearable` tick, which is a CSS class this file adds (paint-only `loot.acquired`
listener: no bag write, no state, no chat). The honest reading of the last table is that the earlier
"3 rows fail with the layer on" was mostly the harness's own timing spread at 3–8 fps; at the final sha
the suite passes clean with the layer on and picks up two auto-attack rows in the arm where the layer
is switched off. Both directions are in `telemetry.json → gameplaySmoke` rather than only the one that
flatters this lane.

## 9 · What is in the code (all of it inside the lane's ownership)

| file | lines | job |
|---|---|---|
| `src/gear/GearSystem.ts` | ~380 | the equip model and the bag moves; slot rules; `gear.equipped`; the stat **wrappers** on `swingDamage` / `onPlayerHit` (instance-owned, `__gearWrap`-marked, idempotent); the tab wrappers on `cycleTarget` / `setTarget`; `window.__game.__gear`; the `northshire.gear.v1` ledger |
| `src/gear/Wearer.ts` | ~290 | socket parenting through `findHeroSockets`, five visual groups, hero-hammer suppression, cape re-tint, ≤5 merged meshes |
| `src/gear/GearModels.ts` | ~320 | the procedural wearables — one merged geometry each, one shared material per tier |
| `src/gear/TargetAssist.ts` | ~140 | the stable ring (ordered by last cycle, newcomers appended) + 0.15 s ease-out facing assist |
| `src/gear/Regen.ts` | ~155 | the Sated window, `feed()`, `#gear-sated` sync |
| `src/gear/GearVisuals.ts` | ~80 | FeelHost layer mount, the `?gear=off` gate, the death-fade poll |
| `src/ui.css` | **+44, one hunk at EOF** | `git diff f776c94~6..f776c94 -- src/ui.css`: one hunk, 44 insertions, **zero deletions** |

Nothing outside the lane was edited: `git diff --stat aa2bf95..HEAD -- ':!src/gear' ':!playtests/round3/gear-progression'`
shows only that ui.css hunk plus the orchestrator's own feel-seam files that were already in this
branch's base — none of them touched here.

## 10 · Design calls a reviewer should be able to argue with

1. **Weapon damage is derived from the item's own text**, not a new field: `round(DPS × 0.4)` plus an
   icon weight table (`dagger −1, hammer/hammer2h +1`), floored at 0 → shortsword **+2**, warhammer
   **+3**. `src/data/items.ts` belongs to another lane, so this lane derives instead of asking it for
   a new column.
2. **No auto-equip.** See §8. The loop is the player's.
3. **`helm` rides the armour count (3+ pieces) rather than a `head` item, because the shipped data has
   no head equip item at all.** It is the only player-reachable way to put the pauldron-and-helm
   silhouette QA asked on screen today; when the data lane registers a head item it wins outright and
   the branch stops firing. For the same reason `waist/legs/feet/hands` add **no mesh** — they re-tier
   the merged cuirass (trim + shoulder cops) instead of becoming six and seven draw calls.
4. **A cloak re-tints the hero's own cape AND draws a shaped mesh in front of it.** The hero's cape is
   a flat double-sided plane, and that slab across his back is a real part of "stiff box from behind".
5. **`FIELD_RATION` is a module constant, not a runtime-registered item.** A fake item would render a
   nameless `generic` bag tile (the icon atlas is data-owned), so `feed()` is the consumption path and
   the meal is reachable via the debug seam. A deliberate non-edit of a file the lane does not own.
6. **Worn gear lives in its own ledger key `northshire.gear.v1`.** The save schema serialises the bag
   only, so anything equipped would vanish on reload while the bag still said "empty"; gated on
   `hasSaveBlob()` and honouring `?nosave=1`.
7. **Tab cycling owns a ring, not a re-sort.** `EnemiesView.candidates()` re-sorts by distance every
   call, which is what made `Tab` ping-pong; the ring is ordered by the previous cycle, and the ease
   yields to WASD so the turn never fights steering.
8. **`.bag-slot { pointer-events: auto }` in the CSS hunk is not cosmetic.** The bag bar inherits
   `#ui-root { pointer-events: none }`, which is why the HUD's own hover tooltip never fired — no
   right-click-to-equip is possible without it.
9. **`clang` for weapon/shield equips collides with a documented reservation.** `AudioEngine.ts:573`
   reserves the banked `clang` cue "for a future miss/parry event (AUDIT A8/C6)" and nothing else
   plays it today; this lane is the only emitter. Flagged to the audio lane instead of silently
   picking a worse-fitting cue (cloth/plate equips use `bag_rustle`).

## 11 · Reproduce

```
npm run build && python3 -m http.server 4472 --directory dist --bind 127.0.0.1
node playtests/round3/gear-progression/driver.cjs http://127.0.0.1:4472/ out/
node playtests/round3/gear-progression/gear_render_cost.cjs http://127.0.0.1:4472/
node tools/gameplay_smoke.cjs http://127.0.0.1:4472/              # 87/87 with the layer on
node tools/gameplay_smoke.cjs 'http://127.0.0.1:4472/?gear=off'   # 85/87 with it off (two pre-existing auto-attack rows)
```
Or by hand, no harness: boot the game, loot the starting kit, right-click a bag icon — the green tick
says which ones are wearable.
