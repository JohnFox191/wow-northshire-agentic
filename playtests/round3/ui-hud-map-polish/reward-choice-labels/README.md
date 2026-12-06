# L3 reward-choice captions no longer print through each other

Lane **`ui-hud-map-polish`** · worker **`reward-choice-labels`** · branch `l3-reward-choice-labels`

## The defect (one sentence)

The "Choose your reward:" row of a quest turn-in printed its item names **through each other**:
every caption was an **88 px** band centred on a **46 px** cell, so two adjacent captions shared
**36 px of ink** — the geometry could not *not* collide.

Reference of the shipped bug (this lane's own reproduction, before any fix):
`before/wolves_2_choice.jpg` — *"Soft Fur-Lined Shoes"* and *"Wolfskin Bracers"* read as one broken
string, exactly the frame in `lore-quests-npcs/.../wolves_06_turnin_choice.jpg`.

## Root cause (the seam that was fixed)

`src/ui/hud2.css`, three rules:

```css
.qd-choice { display: flex; gap: 6px; flex-wrap: wrap; }      /* pitch = 46 + 6 = 52 px */
.choice-cell .choice-name {                                   /* caption = 88 px, centred */
  position: absolute; top: 100%; left: 50%; transform: translateX(-50%); width: 88px; ...
}
```

caption width (88) > cell pitch (52) ⇒ overlap `88 − 52 = 36 px` on every adjacent pair. Nothing
about the text was wrong; it was purely geometry. (The coordinator's brief said "~42 px"; the
measured truth is **36 px**.)

## The fix (CSS-only, inside the three allowed rules)

1. **`.qd-choice`** base `gap: 6px → 28px` → pitch `46 + 28 = 74 px` (this also spaces the quest-log
   reward-preview row, which shares the rule and had the same collision).
2. **`.qd-choice.picks`** (new, the turn-in row specifically) `gap: 34px` → pitch `46 + 34 = 80 px`.
3. **`.choice-cell .choice-name`** `width: 88px → 64px`, plus `overflow-wrap: break-word;
   word-break: break-word;`. 64 px < 74 px (and < 80 px) ⇒ a caption can never reach its neighbour;
   a long Classic name **wraps inside its own column** instead of travelling sideways, and is **never
   truncated**. Font stays `9.5 px`, caption stays centred, `.chosen` gold ring is untouched.

The icons are visually unchanged: same 46 px cell, 36 px centred background icon, quality border.

## Driver

`drive_choice_labels.cjs` — reaches each turn-in through the REAL path
(`__WOW_DEBUG__.gm.accept` → objective via `gm.addBag`/`interactNpc`/`killAll` → talk at the turn-in
NPC via `gm.interactNpc` → DOM click the `.dq.turnin` row → the `.qd-choice.picks` row renders), then
**measures** every caption box. It refuses to call anything green unless the row actually rendered
(a missing row FAILS instead of producing a false-positive "no overlap"). It asserts the served
bundle name equals the built bundle name (from `dist/index.html` and the page's executed `<script>`)
before measuring. The objective is only ever satisfied through the sanctioned `gm` seams the official
smoke already uses — no `forceStatus`, no state injection.

Run it (`ss` is absent ⇒ port is bound-probed with `net`; the `python http.server` is killed by PID):

```sh
ln -s /workspace/wow-northshire-agentic/node_modules node_modules
npm run build                                   # = the build being measured
PORT=4713 node drive_choice_labels.cjs after     # and `before` against the unfixed build
```

`before/` = branch tip built **without** the fix; `after/` = built **with** it. Same driver, same
port flow, same real path. Every number is load-stamped (`/proc/loadavg`) — the host runs ~80–100 on
24 cores.

Quick visual (before/after, 2/3/5-choice rows): `before_after_sheet.jpg`.

## Claims — claim → measured number → verdict

Measured on **every** shipped reward-choice quest (2, 3 and 5 choice rows), not one cherry-picked frame.

| # | Claim | BEFORE (bundle `index-u9RIGcwC.js`) | AFTER (bundle `index-DEAU1nAK.js`) | Verdict |
|---|-------|-------------------------------------|------------------------------------|---------|
| 1 | No two `.choice-name` boxes overlap | **36 px** x-overlap on every pair (2, 3 & 5-choice rows) | **0 px** on every pair | **PASS** |
| 2 | Caption width < cell pitch | cap **88** vs pitch **52** (FAILS by 36) | cap **64** vs pitch **80** (16 px clear) | **PASS** |
| 3 | Caption centred under its own cell | centreOff 0 px | centreOff **0 px** | **PASS** |
| 4 | Caption readable — full name, wraps, no clip | full name (clips horizontally by overlapping) | full name, `scrollWidth ≤ clientWidth+1`, wraps | **PASS** |
| 5 | Font not shrunk below 9 px | 9.5 px | 9.5 px (unchanged) | **PASS** |
| 6 | `.chosen` gold ring untouched | present | present (CSS rule not modified) | **PASS** |

Per-quest, after the fix (all `frame_clean=true`, `centreOff=0`, `maxXoverlap=0`):

| quest (slug) | choices | pitch (px) | caption width (px) | overlap before → after |
|---|---|---|---|---|
| Wolves Across the Border (`wolves_2_choice`) | 2 | 80 | 64 / 64 | **36 → 0** |
| Brotherhood of Thieves (`brotherhood_5_choice`) | 5 | 80 | 64 ×5 | **36 → 0** |
| Bounty on Garrick Padfoot (`bounty_3_choice`) | 3 | 80 | 64 ×3 | **36 → 0** |
| Grape Manifest (`grape_manifest_2_choice`) | 2 | 80 | 64 / 64 | **36 → 0** |
| Skirmish at Echo Ridge (`skirmish_3_choice`) | 3 | 80 | 64 ×3 | **36 → 0** |

Driver outcome: `after` = **17 PASS / 0 FAIL**; `before` = 7 PASS / 10 FAIL (the 10 FAILs *are* the
bug — the overlap and width<pitch assertions on all five quests — which is the point of the
before/after pair).

## Build / smoke / load stamps

- `npx tsc --noEmit` → clean. `npm run build` → green, bundle `index-DEAU1nAK.js` (post-fix).
- Official smoke `node tools/gameplay_smoke.cjs`: **not run to completion in this session — died on
  host memory pressure (3 GB free of 340 GB used, loadavg ~80–100), fore- and detached alike.** A
  foreground pass reached **52/52 PASS** (every dialogue/quest-accept/turn-in/chain check green, incl.
  `turn-in shows completion text + rewards` and `next chain quests unlocked`) before the host killed the
  process; the lane owner re-runs the official smoke on the integrated/merged tree and owns the
  known load-only red row (Digit6/GAME-KEY1 auto-attack flip, `Combat.ts:594`, red at loadavg>100 on
  unrelated tips — not a regression from this CSS-only change).
- Provenance asserted before measuring: built bundle == served bundle == page's executed script.
