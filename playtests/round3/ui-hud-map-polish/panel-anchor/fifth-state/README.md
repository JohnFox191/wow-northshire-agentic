# Fifth state — and the probe was measuring a boot screen

Routed as: *"tools/panel_anchor_probe.cjs on main is still FOUR states, so 'is the merchant pane
covered?' is answered today by the vendor lane's own row, not by your shared probe."* Correct, and the
vendor lane had to write `playtests/round3/npcs-vendor-trainer/pane_rect.cjs` to measure their own pane
because of it. Their instrument is the source of the gesture and it is lifted here.

I added **eight** states, not five, and the thing the fifth state exposed about the first four is worth
more than the state itself.

## The probe was pressing its keys against the boot card

`phase` stays `'boot'` until the boot card is clicked — that click is what starts the world
(`src/ui/BootCard.ts:50`). My probe waited for `window.__WOW_DEBUG__` and started pressing keys. The
game obligingly opened Options, map and sheet **over the boot card**, so four states reported rects, all
inside 1280x720, all green, and none of them were a live world.

Any state needing the world is then impossible, and it fails quietly: the merchant click landed on
`{"x":482,"y":318,"inFront":true}` and nothing opened. The tell was **two different NPCs projecting to
the same screen point** — `npcScreenPos` is not projecting anything. Following the vendor lane's
protocol (click `#boot-card .boot-go` until `phase === 'play'`) fixed it, their measured
`[16,82,372x408]` reproduced exactly, and the first run after that fix scored **17/26 with 9 reds**
(`pre-bootfix/evidence.json`) because the old expectations were never true of a live game. There is now
a row so this cannot regress:

    the probe is measuring the live world, not the boot card :: phase=play

## The eight states, with the rect each one prints

| state | how it is reached | visible `.panel`s (rect) |
| --- | --- | --- |
| boot | nothing pressed | *(none — asserted: a window open at boot is a bug)* |
| Options | `Escape` | esc-menu 470x451@405,135 |
| world map | `M` | bigmap 584x631@348,45 |
| character sheet | `C` | *(the sheet is **not** a `.panel`; this state asserts nothing leaked open)* |
| quest log | `L` | quest-log 660x462@310,129 |
| bag pane | `B` | bag-pane 232x177@1036,439 |
| **merchant pane** | teleport beside Danil, `npcScreenPos`, real `page.mouse.click` | dialogue 560x174@360,273 · **trade-window 372x408@16,82** |
| **training pane** | same gesture on Llane Beshere (`role: trainer_war`) | dialogue 560x174@360,273 · **trade-window 372x408@16,82** |

Keys are the game's own: the boot card lists `L M B H` = quests · map · bags · hide UI. Both pane types
are asserted as *opened* (`{"open":true,"w":372}`) — a rect row for a window that never opened is not
coverage — and closed again before the next state, because an open `.panel` engages the modal guard
(`src/core/Input.ts`) and the next state's click silently does nothing. That cascade cost two unrelated
reds on the first run and is now a row of its own.

## Placement, not size — where my own row was vacuous and reading the evidence caught it

The first version split panels into "centred" and "owns its geometry" by asking the CSSOM whether any
rule other than `.panel` declared geometry. **All seven came back "owned"**, which made the centring row
pass with `no floating panel visible in this state` forever: every shipped panel declares a `width`.
Size is not placement. Requiring `position/top/left/right/bottom/inset` instead:

| panel | what places it | verdict |
| --- | --- | --- |
| bigmap, quest-log, dialogue | only `.panel{position,top,left}` (+ a size of their own) | **rides the centring → must sit at 640,360**, and does |
| esc-menu | `.esc-menu{position,top,left,width}` restates it (to the same centre) | self-placed, printed |
| bag-pane | `.bag-pane{position,top,left,right,bottom,width,inset}` | self-placed, docked bottom-right, deliberately off-centre |
| trade-window | `#ui-root #trade-window{top,left,bottom,width}` | self-placed, beside the gossip frame, deliberately off-centre |

This is the split the vendor lane's finding needed: asserted as *"every visible .panel is centred"* the
rule would have failed the day they gave `#trade-window` its deliberate placement, and the honest fix at
that point would have been to delete the row. Now a window that rides the shared centring is checked, a
window that chose its own spot is named, and neither is a false alarm.

## Coverage is now a checked claim, not a list of habits

    every .panel was opened by one of the 8 states, or is excused with a reason ::
      opened in-state: esc-menu, bigmap, quest-log, bag-pane, dialogue, trade-window
      || excused: loot-window (needs a real kill; covered by tools/gameplay_smoke.cjs rows
      "clicking a corpse opens the loot window" / "E on a corpse opens the loot window"
      (killAll() leaves no corpse, measured))

Run against the shipped four-state probe, the same build scores **12/12 while five of seven panels were
never visible in any state** (`main-probe-blind/evidence.json`: bag-pane, dialogue, loot-window,
quest-log, trade-window). That is the gap stated as a number. A ninth panel now cannot be added without
either a state or a written excuse naming where it is covered.

The loot window is excused rather than faked: opening it needs a real kill, the proven recipe is
`gameplay_smoke`'s `killOne` (target, auto-attack, abilities, chase, retries), and the cheap way in is
closed — measured here, `__WOW_DEBUG__.killAll()` leaves no corpse in `state.mobs` to press `E` on.

## A real bug found by opening the pane, on someone else's surface

One `Escape` with the merchant pane open **opens the Options window and leaves the pane and the dialogue
open**. Measured over time, not inferred:

```
before Escape        {"trade":"OPEN 372x408","esc":"closed","dlg":"OPEN 560x174"}
+600ms after Escape  {"trade":"OPEN 372x408","esc":"OPEN 470x451","dlg":"OPEN 560x174"}
after 2nd Escape     {"trade":"OPEN 372x408","esc":"closed","dlg":"OPEN 560x174"}
```

The mechanism is in their own contract: `Input.pressed(code)` with no owner tag is destructive —
*"the first reader wins and everyone else starves"* (`src/core/Input.ts:148`) — and `Hud.ts:71` reads
Escape that way, so `Trade.ts:206`'s correctly-tagged `pressed('Escape','trade')` never sees the key.
`Input.ts:11-16` names this as a follow-up the contract would not let that branch fix. So a player
cannot dismiss a merchant window with Escape; only its ✕ or walking away works. **Not mine to fix** —
`Hud.ts` and `Trade.ts` are outside this lane's ownership — so it is pinned as a row that asserts the
current behaviour and says what to do when it goes red:

    PINNED: Escape opens Options and does NOT close an open merchant pane (Hud starves the tagged owner)

The probe closes panes with the ✕ the code actually wires (`Trade.ts:159-160`) and comments why.

## Evidence, all three on one bundle

| dir | what it is |
| --- | --- |
| `pre-bootfix/evidence.json` | first fifth-state run, **17/26, 9 reds** — before the boot-card fix, with the vacuous centring row still in it |
| `main-probe-blind/evidence.json` | the probe as shipped on main: **12/12 while 5 of 7 panels were never opened** |
| `final/evidence.json` | **32/32, 0 console errors**, eight states, every rect printed |
| `merged-tip/evidence.json` | the same probe on **this branch merged with `origin/main`** (`index-B5n_f5UE.js`): 32/32, 0 console errors — the tree that actually gets merged |

The first three ran against a **build of `origin/main` (`81c62f6`)**, not of this lane — acceptance was "on
main" — so the JS hash is `index-BUjiZzq-.js`, which differs from this worktree's build only by the
git HEAD sha vite stamps in. Load was 50-60 (a busy host), and it is stated rather than hidden, per the
register's own load rule: these are geometry rows and they are load-insensitive, but a reader should not
have to take that on faith, so the number is in every `STAMP`.

## Falsifiable

```
git worktree add --detach /tmp/x origin/main && cd /tmp/x && npm i && npm run build
python3 -m http.server 4173 --directory dist &
PORT=4173 node tools/panel_anchor_probe.cjs /tmp/out       # SUMMARY ... PASS=32 FAIL=0 of 32
```
