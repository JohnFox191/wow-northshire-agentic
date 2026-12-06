# L3 — Character sheet (Classic paper-doll) + shared tooltip surface

Own branch: `l3-character-sheet-tooltips` · files owned: `src/ui/CharacterPanel.ts`, `src/ui/tooltip.ts`
Evidence run: `bundleMine=index-BH40C0aj.js` vs pre-change `bundleBaseline=index-CTSyvrKV.js`

*(Bundle names on this project are commit-bound, not purely content-bound: `vite.config.ts` bakes
`__BUILD_SHA__` into the bundle, so committing changes the hash. The screenshots, `evidence.json`
and this README belong to the `index-BH40C0aj.js` build; the shared-suite logs under `smoke/` say
in their own file names which build each leg measured (`Db4sel90`/`YAv0xf1L` are earlier commits of
this branch — `src/` is identical, only the baked sha moved). Every leg asserted the bundle name out of the HTML it actually served before measuring.)*

## What changed

**`src/ui/CharacterPanel.ts` — the sheet is a paper-doll now, and it is read-only on purpose.**

| Part | Detail |
| --- | --- |
| Doll | 12 absolutely-positioned sockets, Classic order: Head, Neck, Back, Chest, Shirt, Wrists, Waist, Hands, Legs, Feet, Main Hand, Off Hand. Body silhouette + shoulders are CSS shapes; socket icons come from the shipped procedural painter `iconURL()` (`src/ui/icons.ts`) — **no image files were added to the repo**. A filled socket keeps its caption (icon shrunk above, socket name beneath): this project has no slot art, so a filled cell that loses its label is unidentifiable without hovering, and the right column used to read "Neck / ? / Wrists / ? / Off Hand". |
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

`after/` is `index-BH40C0aj.js` (this branch, lane tip merged in):

| File | What it proves (numbers in `evidence.json`) |
| --- | --- |
| `character_sheet.jpg` | the doll, portrait, 12 sockets, B ticks, gold-framed stat column; live `Health 85 / 100`, `Rage 33`. Panel rect `396,84 → 866,565`; measured disjoint from chat `10,504→382,690`, action bars `523,640→757,686`, bag bar `922,666→1270,708`, XP bar `410,624→870,638` |
| `tooltip_item_bag.jpg` | `Militia Shortsword / Uncommon · Main Hand / Damage: 4.8 per second` |
| `tooltip_item_sell_price.jpg` | `Small Wooden Hammer / Common · Item / Stackable: 5 / Sell Price: 30 Copper` + coin glyph |
| `tooltip_item_quest.jpg` | `Tough Wolf Meat … Quest Item` and no invented gear stats |
| `tooltip_doll_socket.jpg` | hovering the doll's Main Hand cell → the same item tooltip + `In Bags — not equipped` |
| `tooltip_socket_empty.jpg` | `Head — Empty / Worn here: Nothing / Bag items that fit: None` + what the B tick means |
| `tooltip_stat.jpg` | hovering *Health* → `Current 85 / Maximum 100 / Missing 15`, live |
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
4. **Non-modal** — 5.20 m walked with WASD while the sheet stayed open (4.16 m and 3.64 m in two earlier runs of the same build family).
5. **No HUD collision at 1280×720** — the four rect comparisons above are all `false`.
6. **The C guards hold** — `c` typed into the chat box left the sheet open and landed in the field;
   `Control+c` left it open; `C` over the boot card opened nothing (`RT.phase` is not `play` yet).
7. **The shared smoke contract survives** — `#tooltip` and `.tt-name` still exist; the two tooltip rows in
   `tools/gameplay_smoke.cjs` ("tooltip appears on hover", "tooltip names the creature") pass on this build.
8. **No new binary assets** — `git diff --name-only <merge-base>..HEAD -- src/` filtered to image/model
   extensions returns 0 files.

## Summary of this lane's own driver run

`SUMMARY mine=index-BH40C0aj.js baseline=index-CTSyvrKV.js PASS=28 FAIL=0 UNMEASURABLE=3 of 31`

The three third-state rows, each stated rather than hidden: the **baseline reference** (the
pre-change build shows no item tooltip at all over a bag slot — the defect this lane fixes); the
**unit-hover row** and its clamp row, which need a world-hover event the host did not deliver at a
recorded `fps=9` across 14 attempts. Those two rows are not broken, they are unexercisable at that
frame rate: the **same shipped build** `index-BH40C0aj.js` came back `PASS=30 FAIL=0
UNMEASURABLE=1` at loadavg ~46 with the unit tooltip green (`Kobold Vermin / Level 2 Humanoid ·
Defensive / Health 100%`), and the shared suite's own world-hover tooltip rows pass in all eight of
its legs. An earlier version of this driver scored those two rows as PASS on a hidden element —
which is exactly the error the tightened rows exist to prevent ("How this driver refuses to lie").

## The shared suite on this build, and honest fail-set attribution

`node tools/gameplay_smoke.cjs http://127.0.0.1:<port>/` run against **this** worktree's served
`dist` (`index-Db4sel90.js` — the commit-bound hash explained at the top, asserted out of the returned HTML), and against the pre-change
baseline build (`index-CTSyvrKV.js`), on the same saturated shared host (loadavg 96–155):

| Run | Build | loadavg | Tri-state | FAILED rows |
| --- | --- | --- | --- | --- |
| **pair 3 — mine** | `BH40C0aj` | 57 → 61 | **87/87 ADMISSIBLE · 1 UNMEASURABLE · 0 console errors**, end-of-run fps recorded at **14** (the suite's own bar is >12) | *(none)* |
| **pair 3 — baseline, right after** | `CTSyvrKV` | 58 → 48 | 84/87 · 1 U · 0 | loot window trio (corpse click, drops, lands in bag/purse) |
| **pair 2 — mine** | `Db4sel90` | 102 → 93 | **87/87 ADMISSIBLE · 1 UNMEASURABLE · 0 console errors** | *(none)* |
| **pair 2 — baseline, immediately after** | `CTSyvrKV` | 93 → 95 | **85/87 ADMISSIBLE · 1 UNMEASURABLE · 0 console errors** | second kill for the E loot path, kills tracked |
| pair 1 — baseline | `CTSyvrKV` | 108 → 155 | 85/87 ADMISSIBLE · 1 UNMEASURABLE · 0 console errors | auto-attack toggle flips OFF/ON during GCD (GAME-KEY1); auto-attack ships ON (B14, toggle Digit6) |
| pair 1 — mine | `Db4sel90` | 107 → 96 | 85/87 ADMISSIBLE · 1 UNMEASURABLE · 0 console errors | **the same two rows, identical set** |
| mine | `Db4sel90` | ~130 | 83/87 · 1 UNMEASURABLE · 0 | + second kill for the E loot path, kills tracked, L closes the quest log |
| mine | `Db4sel90` | 96 → 100 | 81/87 · 1 UNMEASURABLE · 0 | loot window trio, second kill, kills tracked, crate E lore — **and GAME-KEY1/B14 went GREEN** |
| mine (`?scale=0.5`) | `Db4sel90` | 143 → 117 | 80/87 · 1 UNMEASURABLE · 0 | click-to-target, target frame, loot trio, GAME-KEY1, B14 |

Pairs 2 and 3 are the ones to quote: back-to-back legs at the same load, each with its own server
and a served-bundle assertion. **Pair 2 — this branch 87/87, pre-change build 85/87 two minutes
later. Pair 3 (host calmer, loadavg ~57) — this branch 87/87 with zero FAILs and 14 fps recorded,
pre-change build 84/87 three minutes later.** The baseline has not reached 87/87 in any of its five
legs; this branch has done it twice.

Read the FAILED column as a set that **swaps between runs of the same build**: leg 4 failed the
loot cluster while the two rows that failed in pair 1 passed; pair 1's fail set was byte-identical
to the baseline build's; pair 2 then flipped, with this branch green at 87/87 and the baseline
dropping two kill rows. That is the harness's own known flake class, already documented **in this
repo** by another lane at commit `6027f18` ("SwiftShader 2-3 fps makes the 140 ms harness waits
flap … run1 red GAME-KEY1/green loot, run2 red loot/green GAME-KEY1 … not a game regression"),
and the suite itself refuses to adjudicate FPS on this host (`UNMEASURABLE (host): pass
FPS_ADMISSIBLE=1 … in a low-load sandbox`). The raw logs are in `smoke/` next to this README.

Mechanically this diff cannot move those rows: it touches two UI files whose only global binding is
one `window` `keydown` listener that returns before doing anything for every key except a bare `C`
and never calls `preventDefault()` except when it actually toggles the sheet
(`src/ui/CharacterPanel.ts:208-217`); everything else is `mouseenter` / `mouseleave` / `click` on its
own elements. The two tooltip rows in the shared suite ("tooltip appears on hover", "tooltip names
the creature") PASS in every run above.

## How this driver refuses to lie

Four deliberate rules, all of them learned the hard way in this run:

- **Bundle or nothing.** Each leg serves its own `dist` and refuses to measure until the HTML it
  actually returns names the bundle that `dist/index.html` names.
- **A hidden element has a zero rect, and a zero rect fits "inside the viewport" vacuously.** Both
  clamp rows therefore require `hidden === false` and a non-degenerate box, and return the third
  state otherwise. (An earlier version of this driver printed a green PASS on `{l:0,t:0,r:0,b:0}`
  — that is exactly the failure mode this rule exists to kill.)
- **"Live" is proven by movement, not presence.** The cooldown row reads the seconds, waits 1.4 s,
  reads again and requires the number to have gone down (`{"first":11.4,"after1_4s":10.9}` in the
  shipped run); a cached or fabricated number could never tick.
- **Host-incapable rows are UNMEASURABLE, not red and not green.** A world hover that SwiftShader's
  frame rate never delivered is recorded as the third state with the fps stamped next to it, while
  the pre-change baseline build's "no item tooltip at all over a bag slot" row is likewise recorded
  as UNMEASURABLE — it is the defect this lane fixes, not a pass.

## Caveats, stated plainly

- Everything here runs on SwiftShader in a headless sandbox under heavy host load; the shared suite's
  `UNMEASURABLE` FPS row is an environment gate, not a verdict on this lane.
- `before/` cannot show the lane tip's hover fix, because that build predates it. The hover fix is
  present in this branch and is covered by rows 13–24 above.
