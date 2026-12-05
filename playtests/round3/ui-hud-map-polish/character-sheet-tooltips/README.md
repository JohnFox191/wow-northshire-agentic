# L3 — Character sheet (Classic paper-doll) + shared tooltip surface

Own branch: `l3-character-sheet-tooltips` · files owned: `src/ui/CharacterPanel.ts`, `src/ui/tooltip.ts`
Evidence run: `bundleMine=index-Db4sel90.js` vs pre-change `bundleBaseline=index-CTSyvrKV.js`

## What changed

**`src/ui/CharacterPanel.ts` — the sheet is a paper-doll now, and it is read-only on purpose.**

| Part | Detail |
| --- | --- |
| Doll | 12 absolutely-positioned sockets, Classic order: Head, Neck, Back, Chest, Shirt, Wrists, Waist, Hands, Legs, Feet, Main Hand, Off Hand. Body silhouette + shoulders are CSS shapes; socket icons come from the shipped procedural painter `iconURL()` (`src/ui/icons.ts`) — **no image files were added to the repo**. |
| Portrait | procedural `portraitURL()` face in a gold frame + level badge, same source the minimap and quest log already use. |
| Numbers | Health/Rage/Damage Dealt/Damage Taken/Kills/Critical Hits from `RT.combat.stats()` + `playerDef()`; purse via `fmtMoney(RT.state.money)`; XP against the real curve (`XP_TO_NEXT`, `player.xp`); "Slots in Bags n/16" against the real `BAG_CAPACITY` with an overflow warning. |
| Honesty | a bag item marks its socket with a gold **B** tick (legend: *"B = carried in your bags, never worn"*), and its tooltip adds *"In Bags — not equipped"*. There is **no equip system in the game**, so the sheet claims none. |
| Non-modal | the sheet deliberately does **not** carry the `panel` class, so `Input.uiModal()` leaves WASD live while it is open — exactly how a Classic paper-doll behaves (the lane spec's `WASD 仍可移动`). Only the sockets and stat rows are `pointer-events:auto`; the rest of the window lets world clicks through. |
| Refresh | bus events (`change:bag`/`hp`/`rage`/`xp`/`level`/`combat`) — no polling loop; the tooltip side re-reads live state through the same `RT.combat.abilityStates()` seam the action bar uses. |

**`src/ui/tooltip.ts` — one Classic 1.12 tooltip surface for items, spells, units and info.**
Quality-coloured name, `Quality · Slot` line, the authored `equip.stats` string re-laid-out into rows,
`Stackable: n`, italic flavour text, `Quest Item`, `Sell Price:` spelled by `fmtMoney()` with CSS coin
glyphs, ability `N Rage · n sec cooldown · n charges` plus a **live** `Cooldown: 8.4 sec` / `Uses left:` /
"no target" / "not enough rage" line, unit live `Health nn%` + threat word, and a two-axis viewport clamp
with flip. Both lane-tip fixes are retained: the `ui-hit-regions` rule that makes bag cells and filled
action slots hoverable at all, and the `'unit'` vs `'dom'` ownership stamp so Hud's 10 Hz tick can only
stomp unit tooltips (item/ability tooltips are now *pinned* and live-repainted instead of vanishing).

## How to reproduce

```bash
npx tsc --noEmit && npm run build            # both green
node playtests/round3/ui-hud-map-polish/character-sheet-tooltips/drive_evidence.cjs
# PORT/BASE_PORT are env-overridable; the driver serves THIS dist and the pre-change
# baseline dist itself and refuses to measure unless the served HTML names the built bundle.
node tools/gameplay_smoke.cjs http://127.0.0.1:<port>/   # shared suite, on the served own build
```

## Artifacts

`before/` is the **pre-change** build (`4c8557f`, i.e. before this branch and before the lane tip):

| File | What it shows |
| --- | --- |
| `before/character_sheet.jpg` | the old flat list: no doll, `beforeSocketCount = 0` sockets in the DOM |
| `before/tooltip_item_bag.jpg` | **no tooltip at all** over a bag slot with a real cursor (the row is recorded UNMEASURABLE, not passed) |
| `before/tooltip_ability.jpg` | same gap over an action-bar slot |

`after/` is `index-Db4sel90.js` (this branch, lane tip merged in):

| File | What it proves (numbers in `evidence.json`) |
| --- | --- |
| `character_sheet.jpg` | the doll, portrait, 12 sockets, B ticks, gold-framed stat column. Panel rect `396,84 → 866,565`; measured disjoint from chat `10,504→382,690`, action bars `523,640→757,686`, bag bar `922,666→1270,708`, XP bar `410,624→870,638` |
| `tooltip_item_bag.jpg` | `Militia Shortsword / Uncommon · Main Hand / Damage: 4.8 per second` |
| `tooltip_item_sell_price.jpg` | `Small Wooden Hammer / Common · Item / Stackable: 5 / Sell Price: 30 Copper` + coin glyph |
| `tooltip_item_quest.jpg` | `Tough Wolf Meat … Quest Item` and no invented gear stats |
| `tooltip_doll_socket.jpg` | hovering the doll's Main Hand cell → the same item tooltip + `In Bags — not equipped` |
| `tooltip_socket_empty.jpg` | `Head — Empty / Worn here: Nothing / Bag items that fit: None` + what the B tick means |
| `tooltip_stat.jpg` | hovering *Health* → `Current 86 / Maximum 100 / Missing 14`, live |
| `tooltip_ability.jpg` | `Rend / Key 4 / 8 Rage · 6 sec cooldown / Wound the target…` (+ refusal reason when uncastable) |
| `tooltip_ability_cooldown.jpg` | bandaged with Bandage, then `Cooldown: 11.3 sec / Uses left: 1 of 2` — seconds read live off `CombatSystem` at hover time |
| `tooltip_unit.jpg` | `Kobold Vermin / Level 2 Humanoid · Defensive / Health 100%` — the `tools/gameplay_smoke.cjs` contract still holds |

## Claims that can be checked (and how)

1. **`C` opens it, `C` closes it** — `evidence.json` rows "C opens the character sheet" / "C closes the sheet".
2. **Nothing is invented** — every printed row traces to shipped state: the DPS line is the authored
   `equip.stats` string, XP is `player.xp` vs `XP_TO_NEXT`, purse is `RT.state.money`, the 16 slots are
   `BAG_CAPACITY`. There is **no** `Requires Level` row and **no** attack-speed/DPS-from-engine row, because
   `ItemDef` (`src/state/types.ts`) has no level field and `Combat.ts` keeps `SWING_TIME` private and
   exposes only `swingIn` — so those two Classic rows are deliberately absent rather than faked.
3. **Nothing is ever worn** — 12 sockets, all empty of equipment; `filled` requires a `RT.loot.bag` entry
   whose `ItemDef.equip.slot` matches, and always carries the B tick + "not equipped" line.
   `shirt` and `wrists` are permanently empty because no shipped item names those slots
   (`wolfskin_bracers` is authored as `hands`), and the doll says so instead of lying.
4. **Non-modal** — 3.64 m walked with WASD while the sheet stayed open.
5. **No HUD collision at 1280×720** — the four rect comparisons above are all `false`.
6. **The C guards hold** — `c` typed into the chat box left the sheet open and landed in the field;
   `Control+c` left it open; `C` over the boot card opened nothing (`RT.phase` is not `play` yet).
7. **The shared smoke contract survives** — `#tooltip` and `.tt-name` still exist; the two tooltip rows in
   `tools/gameplay_smoke.cjs` ("tooltip appears on hover", "tooltip names the creature") pass on this build.
8. **No new binary assets** — `git diff --name-only <merge-base>..HEAD -- src/` filtered to image/model
   extensions returns 0 files.

## Summary of this lane's own driver run

`SUMMARY mine=index-Db4sel90.js baseline=index-CTSyvrKV.js PASS=30 FAIL=0 UNMEASURABLE=1 of 31`
The single UNMEASURABLE row is the **baseline reference** ("no tooltip on the baseline build"), which is
the defect this lane builds on — recorded as a third state, never as a pass.

## Caveats, stated plainly

- Everything here runs on SwiftShader in a headless sandbox under heavy host load; the shared suite's
  `UNMEASURABLE` FPS row is an environment gate, not a verdict on this lane.
- `before/` cannot show the lane tip's hover fix, because that build predates it. The hover fix is
  present in this branch and is covered by rows 13–24 above.
