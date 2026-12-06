# gear-progression — Round 3 lane evidence (lane `combat-feel-abilities`, 2026-12-05)

Answers QA round 3 §4 ("gear is invisible: no equip loop, no wearable meshes, no stat hooks") with a
player-reachable equip loop, five visible wearable groups, real stat hooks, stable tab-targeting, and
out-of-combat food regen — and proves the difference with **one artifact and one query flag**.

**Artifact identity, asserted before any measurement.** Built with `npm run build`, served statically
on `127.0.0.1:4472`, and the served bytes were compared against `dist/` with `cmp`:
`served assets/index-CAxy7NDs.js` == `dist/assets/index-CAxy7NDs.js`, and the bundle carries the
git sha `76a5b1e` as `window.__northshire.build`. The A/B pair below was captured from the identical
bundle at its own commit `ce6fc5e` (`ident.build` / `ident.bundle` are recorded per arm inside
`telemetry.json`, and both arms report the *same* bundle path — that is what makes the pair honest).

## The A/B seam

`?gear=off` (the lane's own `FEEL.gear` switch, `src/feel/contract.ts`) makes `GearVisuals.init()`
return before it mounts a single subsystem: no equip wrappers, no socket parenting, no tab assist, no
regen, and `window.__game.__gear` is never published. So `before` and `after` are the **same bytes**
one query-string character apart — not two checkouts, and not a build-time ifdef.

Both arms are driven the same way: `gm.addBag()` grants the *same six items into the same bag*, then
the hero is teleported to the identical stand and the camera arm is set to the identical yaw/pitch/dist.

## The pair — 1280×720, same stand (4, 40), same facing (yaw 0), same camera arm

| Frame | `?gear=off` (LEFT) | default (RIGHT) | hero | camera | dist |
|---|---|---|---|---|---|
| behind | `before_behind.jpg` | `after_behind.jpg` | (4, 0, 40) | (4, 4.1, 28.8) | 11.2 m |
| front | `before_front.jpg` | `after_front.jpg` | (4, 0, 40) | (4, 4.2, 51.8) | 11.8 m |
| kit close | `before_kit_close.jpg` | `after_kit_close.jpg` | (4, 0, 40) | (4, 3.9, 47.7) | 7.7 m |

Mounted sheets: `pair_behind.jpg`, `pair_front.jpg`, `pair_kit.jpg` (left = `?gear=off`, right = default).
`identify` reports **1280×720** on every individual frame; the sheets are two 640×360 tiles.

What changes on screen: the recruit in a flat blue tabard becomes a Stormwind militia volunteer —
gold-trimmed **helm**, blue **plate** cuirass with shoulder cops, a kite **shield** hung belt-high and
canted off the left arm, a shaped **cloak** with a gold clasp and a scalloped hem, and the **sword**
in the right hand. His bag bar loses the six cells (they are ON him now) and the chat log gains
`You equip …` lines. `visuals()` reads `["mainhand","offhand","plate","helm","cloak"]`.

## The measured numbers (`telemetry.json → claims`)

| | `?gear=off` | default | delta |
|---|---|---|---|
| `swingDamage()` min of 20 | **9** | **11** | **+2** = the sword's derived bonus |
| `swingDamage()` max of 20 | 13 | 15 | +2 |
| HP lost from 50 raw hits (`onPlayerHit(5)×10`) | 50 | **29** | **21 absorbed** |
| `__feel.equips` | 0 | **6** | 6 |
| gear meshes under `gearAnchor:*` | 0 | **5** | 5 |
| `renderer.info.render.calls` | 62 | 66 | +4 cross-arm |
| `__gear.numbers()` | `null` (no API) | `damageBonus 2, armor 44, armorReduction 0.423, swing 11` | — |

The armour number is not a screenshot: 50 raw → 29 through `armorReduction = armor/(armor+60)` =
44/104 = 0.4231, and 50 × (1 − 0.4231) = 28.85 → 29. The seam is arithmetic, not decoration.
`layersDown` is `[]` in both arms and `errors` is `[]` — the gear layer never threw.

## `upgrade.mp4` — the loop, in one take (30.3 s, 149 frames, 1.6 MB)

Beat sheet, with the frame index from the capture:

| frames | what happens | proof read back out of the page |
|---|---|---|
| 0–16 | bag full, nothing worn | `.bag-slot` cells show 6 items, `visuals()` empty |
| 16–37 | **auto-equip**: the rewards land and the game dresses the recruit | `visuals` = 5 groups, `equips` = 6 |
| 37–65 | runs to the kobold camp, `Tab` ×2, swings | `combat.target` = "Kobold Vermin", `damageDealt` 11 |
| 65–113 | **mid-fight upgrade**: a `militia_warhammer` arrives and is RIGHT-CLICKED in the bag bar at (943, 687) | `mainhand` → `militia_warhammer`, `damageBonus` 2 → **3**, swing floor 11 → **12**, chat: `You equip Militia Warhammer. +1 swing damage.` then `You crit Kobold Vermin for 24.` |
| 113–149 | **the meal**, out of combat at 42 HP | HP 42 → **56**, `#gear-sated.on` = true (the green buff bar under the player frame) |

The right-click is a real `mouse.click(button:'right')` on the measured centre of the `.bag-slot`
element — the DOM element's own coordinates, not a guessed pixel. The video is a CDP
`Page.screencastFrame` capture encoded with the sandbox's ffmpeg.

**The clip plays at wall clock:** `captureSeconds 30.1` (CDP timestamps) vs `wallSeconds 30.2` (this
process's clock) vs `durationSeconds 30.3` (ffprobe on the mp4). The encode rate is therefore the
*honest SwiftShader capture rate*, **4.914 fps** — the software rasteriser's ceiling at 1280×720, not
the game's (the same build runs 20 fps on a GPU; see the FPS rows in earlier round's telemetry).

## Offloaded verification (Daytona)

`driver.cjs` is written to run unmodified in the cloud pipeline, which is where the authoritative
same-sha pixels come from (`run_playtest.py` git-archives the committed tree, so the sandbox's own
`vite build` bakes exactly the HEAD sha):

```
python3 tools/daytona/run_playtest.py --name wow-ccaf-gear-shots --src . --scenario script \
        --script playtests/round3/gear-progression/driver.cjs --out … --budget 15m --scenario-env PHASE=shots
python3 tools/daytona/run_playtest.py --name wow-ccaf-gear-video … --scenario-env PHASE=video
```

`PHASE` exists because `run_playtest.py` gives a scenario 240 s and the full capture (two arms of
screenshots + a screencast + an ffmpeg encode) does not fit that on 4 vCPU of SwiftShader.

## What is in the code (all of it inside the lane's ownership)

| file | lines | job |
|---|---|---|
| `src/gear/GearSystem.ts` | 369 | the equip model and the bag moves; slot rules; `gear.equipped` emit; stat parsers; **wrappers** around `swingDamage` / `onPlayerHit` / `cycleTarget` / `setTarget` (installed on the instance, marked `__gearWrap`, idempotent); the `window.__game.__gear` debug seam; the `northshire.gear.v1` ledger |
| `src/gear/Wearer.ts` | 280 | socket parenting via `findHeroSockets`, the five visual groups, hero-hammer suppression, cape re-tint, ≤5 merged meshes |
| `src/gear/GearModels.ts` | 315 | the procedural wearables (one merged geometry each, one shared gear material per quality tier), quality/trim rules, optional `GEAR_GLB` override |
| `src/gear/TargetAssist.ts` | 138 | the stable tab ring + 0.15 s ease-out facing assist |
| `src/gear/Regen.ts` | 153 | the Sated window, `feed()`, the `#gear-sated` sync |
| `src/gear/GearVisuals.ts` | 79 | the FeelHost layer mount, the `?gear=off` gate, the death-fade poll |
| `src/ui.css` | +44 | exactly **one** hunk appended at EOF (verified: `git diff aa2bf95..HEAD -- src/ui.css` = one hunk, 44 insertions, **zero** deletions) |

Nothing outside the lane was touched: `git diff --stat aa2bf95..HEAD -- ':!src/gear' ':!playtests/round3/gear-progression'`
shows only `src/ui.css` (my hunk) plus the orchestrator's own feel-seam files that were merged into
this branch's base (`src/feel/**`, `Combat.ts`, `Game.ts`, `Enemy.ts`, `main.ts`, `combatText.ts`,
`CombatJuice.ts`) — none of them edited by this lane.

## Design calls a reviewer should be able to argue with

1. **Weapon damage is derived from the item's own text**, not a new field: `round(DPS × 0.4)` plus an
   icon weight table (`dagger −1, hammer/hammer2h +1`), floored at 0 → `militia_shortsword` = **+2**
   and `militia_warhammer` = **+3**. `src/data/items.ts` is another lane's file, so the lane derives
   instead of asking it to carry a new column.
2. **`helm` rides the armour count (3+ pieces), not a `head` item — because no `head` equip item
   exists in the shipped data.** This is the only player-reachable way to put the pauldron-and-helm
   silhouette QA asked for on screen today; the day the data lane registers a head slot item, it
   wins outright and that branch stops firing. Same reason for the soft-slot rule: `waist/legs/feet/
   hands` add **no mesh**, they raise the merged breastplate's armour tier (trim + shoulder cops).
3. **A cloak re-tints the hero's own cape; the shaped cloak mesh draws in front of it.** The hero's
   cape is a flat double-sided plane, and that slab across his back is a real part of "stiff box from
   behind"; the new cloak is wider and longer than the plane and the plane is re-tinted to match so
   no colour seam shows at the hem. Five meshes maximum, budget ≤6 draw calls.
4. **`FIELD_RATION` is a module constant, not a fake item.** Registering a runtime item would render a
   nameless `generic` tile in the bag bar (the icon atlas is data-owned), so `feed()` is the
   consumption path and the meal is reachable through the debug seam and the auto-sated-on-level path.
   This is a deliberate non-edit of a file the lane does not own.
5. **Worn gear lives in its own ledger key `northshire.gear.v1`.** The save schema serialises the bag
   only, so anything equipped would vanish on reload while the bag still said "empty". Reads/writes
   are gated on `hasSaveBlob()` and honour `?nosave=1`.
6. **Tab cycling owns a ring, not a re-sort.** `EnemiesView.candidates()` re-sorts by distance every
   call, which is what made `Tab` ping-pong between the two nearest mobs; the assist freezes a ring
   per target-set signature and eases yaw 0.15 s so the camera is not whipped around.
7. **`.bag-slot { pointer-events: auto }` is in the CSS hunk and it is not cosmetic.** The bag bar
   inherits `#ui-root { pointer-events: none }`, which is why the HUD's own hover tooltip never
   fired — no right-click-to-equip is possible without it.
8. **`clang` for weapon/shield equips collides with a reservation.** `AudioEngine.ts:573` says the
   banked `clang` cue "stays reserved for a future miss/parry event (AUDIT A8/C6)". Nothing in the
   game plays it today; this lane is the only emitter. Flagged for the audio lane rather than
   silently picking a worse-fitting cue (cloth/plate equips use `bag_rustle`).

## Reproduce

```
npm run build && npx serve -s dist -l 4472         # or any static server over dist/
node playtests/round3/gear-progression/driver.cjs http://127.0.0.1:4472/ out/
node tools/gameplay_smoke.cjs 'http://127.0.0.1:4472/?gear=off'   # the seam must not break the game
```
The A/B is also one manual step: load the game, loot the starting kit, right-click a bag cell.
