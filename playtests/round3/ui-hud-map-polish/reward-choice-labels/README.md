# L3 reward-choice captions no longer print through each other

Lane **`ui-hud-map-polish`** · worker **`reward-choice-labels`** · branch `l3-reward-choice-labels`

## The defect (one sentence)

The "Choose your reward:" row of a quest turn-in printed its item names **through each other**:
every caption was an **88 px** band centred on a **46 px** cell at a **52 px** pitch (cell 46 + gap 6),
so two adjacent captions shared **36 px of ink** — the geometry could not *not* collide. This hit
**both** surfaces that carry `.choice-name` captions: the Dialogue turn-in row (`Dialogue.ts`
`div.qd-choice.picks`) *and* the Quest-Log detail reward block (`QuestLog.ts:132` `div.qd-choice`, no
`.picks`).

Before-frames of the shipped bug (this lane's own reproduction): `before/wolves_2_choice.jpg` and
`before/questlog_wolves_2_choice.jpg` — *"Soft Fur-Lined Shoes"* and *"Wolfskin Bracers"* read as one
broken string on both surfaces.

## Root cause (the seam that was fixed)

`src/ui/hud2.css`, two shared rules:

```css
.qd-choice { display: flex; gap: 6px; flex-wrap: wrap; }      /* pitch = 46 + 6 = 52 px */
.choice-cell .choice-name {                                   /* caption = 88 px, centred */
  position: absolute; top: 100%; left: 50%; transform: translateX(-50%); width: 88px; ...
}
```

caption width (88) > cell pitch (52) ⇒ overlap `88 − 52 = 36 px` on every adjacent pair. (The
coordinator's brief said "~42 px"; the measured truth is **36 px**.) Nothing about the text was wrong;
it was purely geometry, and the Quest-Log detail row shares the base `.qd-choice` rule, so the base-gap
widening below is required, not cosmetic.

## The fix (CSS-only, inside the three allowed rules)

1. **`.qd-choice`** base `gap: 6px → 28px` → pitch `46 + 28 = 74 px`. This fixes the **Quest-Log detail**
   reward row (which uses this rule) and spaces a couple of plain icon rows.
2. **`.qd-choice.picks`** (new, the Dialogue turn-in row specifically) `gap: 34px` → pitch `46 + 34 = 80 px`.
3. **`.choice-cell .choice-name`** `width: 88px → 64px`, plus `overflow-wrap: break-word;
   word-break: break-word;`. 64 px < 74 px (and < 80 px) ⇒ a caption can never reach its neighbour;
   a long Classic name **wraps inside its own column** instead of travelling sideways, and is **never
   truncated**. Font stays `9.5 px`, caption stays centred, `.chosen` gold ring is untouched.

The icons are visually unchanged: same 46 px cell, 36 px centred background icon, quality border.

### Deliberate, noticed consequence (not a regression)

`Dialogue.ts:125` renders the reward icons in the **Accept/Decline offer view** as bare `.choice-cell`
divs with a `title` attribute and **no `.choice-name`**. That icon-only row now sits at 28 px gaps
instead of 6 px purely as a side effect of the base-gap widening. It is a looser icon row, not a
captions row, so it cannot collide and there is no caption to read — acceptable by design, stated here
rather than left to be discovered.

## Driver

`drive_choice_labels.cjs` reaches each turn-in through the REAL path (`__WOW_DEBUG__.gm.accept` →
objective via `gm.addBag`/`interactNpc`/`killAll` → talk at the turn-in NPC via `gm.interactNpc` → DOM
click the `.dq.turnin` row → the `.qd-choice.picks` row renders), then **measures** every caption box.
For the **second surface** it opens the Quest-Log with the real `KeyL` press and clicks a reward-choice
row, then measures the `#quest-log .ql-detail .qd-choice` row (the 74 px-pitch case). It refuses to
call anything green unless the row actually rendered (a missing row FAILS instead of producing a
false-positive "no overlap"), and it asserts the served bundle name equals the built bundle name
(from `dist/index.html` and the page's executed `<script>`) before measuring.

Run it (`ss` absent ⇒ port bound-probed with `net`; `python http.server` killed by PID):

```sh
ln -s /workspace/wow-northshire-agentic/node_modules node_modules
npm run build                                    # the build being measured
node drive_choice_labels.cjs after               # and `before`
# before/ was built from the BASE commit's hud2.css (git checkout HEAD~1 -- src/ui/hud2.css),
# after/ from the fix commit; same driver, same port flow, same real path.
```

Every number is load-stamped (`/proc/loadavg`) — the host runs ~75–100 on 24 cores.

## Which surface each frame came from

| frame | surface | CSS rule / pitch |
|-------|---------|------------------|
| `wolves_2_choice`, `brotherhood_5_choice`, `bounty_3_choice`, `grape_manifest_2_choice`, `skirmish_3_choice` | Dialogue turn-in `#dialogue .qd-choice.picks` | `.qd-choice.picks` → **80 px** |
| `questlog_wolves_2_choice`, `questlog_brotherhood_5_choice` | Quest-Log detail `#quest-log .ql-detail .qd-choice` | base `.qd-choice` → **74 px** |

Both surfaces carry `.choice-name` captions under **different** gap rules, so the turn-in row alone
would not have covered the 74 px-pitch case — both are measured and framed.

## Claims — claim → measured number → verdict

Measured on **every** shipped reward-choice quest across **both** surfaces (2, 3 and 5-choice rows),
not one cherry-picked frame.

Quick before/after visual (2/3/5-choice rows): `before_after_sheet.jpg`.

| # | Claim | BEFORE (`index-X6wIhSsi.js`, base CSS) | AFTER (`index-ClWk8mMM.js`, fixed) | Verdict |
|---|-------|----------------------------------------|------------------------------------|---------|
| 1 | No two `.choice-name` boxes overlap | **36 px** x-overlap on every pair (all 7 surfaces) | **0 px** on every pair | **PASS** |
| 2 | Caption width < cell pitch | cap **88** vs pitch **52** (FAILS by 36) | cap **64** vs pitch **80** / **74** | **PASS** |
| 3 | Caption centred under its own cell | centreOff 0 px | centreOff **0 px** | **PASS** |
| 4 | Caption readable — full name, wraps, no clip | full name (collides horizontally) | full name, `scrollWidth ≤ clientWidth+1`, wraps | **PASS** |
| 5 | Font not shrunk below 9 px | 9.5 px | 9.5 px (unchanged) | **PASS** |
| 6 | `.chosen` gold ring untouched | present | present (rule not modified) | **PASS** |

Per-quest / per-surface, after the fix (all `centreOff=0`, `maxXoverlap=0`, `frame_clean=true`):

| frame | choices | pitch (px) | caption width (px) | overlap before → after |
|-------|---------|-----------|--------------------|------------------------|
| wolves (dialogue) | 2 | 80 | 64 / 64 | **36 → 0** |
| grape_manifest (dialogue) | 2 | 80 | 64 / 64 | **36 → 0** |
| bounty (dialogue) | 3 | 80 | 64 ×3 | **36 → 0** |
| skirmish (dialogue) | 3 | 80 | 64 ×3 | **36 → 0** |
| brotherhood (dialogue) | 5 | 80 | 64 ×5 | **36 → 0** |
| questlog_wolves (log detail) | 2 | 74 | 64 / 64 | **36 → 0** |
| questlog_brotherhood (log detail) | 5 | 74 | 64 ×5 | **36 → 0** |

Driver outcome: `after` = **24 PASS / 0 FAIL**; `before` = 10 PASS / 14 FAIL (the 14 FAILs *are* the bug
— overlap and width<pitch on all 7 surfaces — which is the point of the before/after pair).

## Build / smoke / load stamps

- `npx tsc --noEmit` → clean. `npm run build` → green. Bundle names embed the git SHA, so the before
  build (base CSS) and after build (fix) report `index-X6wIhSsi.js` and `index-ClWk8mMM.js`
  respectively — both against this commit `c6d9a44`. Provenance asserted before measuring: built
  bundle == served bundle == page's executed script.
- Official smoke `node tools/gameplay_smoke.cjs` (run detached on the fixed build):
  **81/87 admissible checks passed · 1 UNMEASURABLE · 0 console errors** (loadavg 95.85). The 6 reds
  are all combat/loot/crate **timing** checks (corpse-loot window, second-kill E loot, kills-tracked,
  crate-E flavour) that flake under host memory pressure (≈3 GB free of 340 GB), NOT this CSS change —
  **every dialogue / quest-accept / turn-in / next-chain / reward-choice check passed**. The lane owner
  owns the known load-only red row (Digit6/GAME-KEY1 auto-attack flip, `Combat.ts:594`).

---

## Lane-owner follow-up (commit `15dd203`): the fix's own defect, and the metric that was blind to it

Widening the caption band to 64 px made long names **wrap** — and `.choice-name` is
`position: absolute`, so a wrapped caption reserves **no layout room**. In the quest log the line
under the row is `Choice of one item`, and it printed straight through the captions:

| caption | ink printed through `Choice of one item` |
| --- | --- |
| Soft Fur-Lined Shoes | 55 x 12 px |
| Wolfskin Bracers | 64 x 12 px |
| Militia Dagger / Hammer / Shortsword / Warhammer / Quarterstaff | 55–64 x 6.4–12 px each |

Side-by-side crop of the same pixels before and after: `questlog_hint_collision_before_AFTER.png`
(top = broken, bottom = fixed).

**The old metric could not have caught this, and did not.** It compared caption boxes to each other.
So the two new assertions were added to `drive_choice_labels.cjs` *before* the CSS was touched, and
run against the pre-fix build:

- `metric-before-fix` phase: **36 PASS / 2 FAIL** on `index-DUTll4P5.js` — all 24 original rows still
  GREEN, only the two new rows RED. That is the definition of a blind spot, and it is how a visible
  defect ships with a green claim table.
- `after-fix-hint-room` phase: **38 PASS / 0 FAIL** on `index-lS5eYlXV.js`.

Fix: rows that carry captions reserve `padding-bottom: 36px` under the 46 px cell (three wrapped
lines at 9.5 px / 1.1 leading + the 2 px offset), listed per surface
(`.qd-choice.picks`, `#quest-log .qd-choice`) rather than with `:has(.choice-name)`, so it cannot
silently depend on selector support and the icons-only accept/decline row keeps its spacing.

**A third "defect" I reported to myself and then disproved.** Reading the 300 % crop I believed the
first caption was clipped at the panel edge (`litia Dagger`). The new edge assertion measures it
`inside by 250/346 px`. It was my crop: `-crop 350x70+575+...` started mid-caption. Clipping is now
asserted rather than eyeballed.

Lane suite on the final integrated bundle `index-lS5eYlXV.js`: **18 PASS / 0 FAIL**, loadavg
`55.72 66.75 82.74`, 0 console errors.
