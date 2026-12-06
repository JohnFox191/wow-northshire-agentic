# World map (M) + minimap icons — lane evidence

Owner: L3 worker `task_567621f3e55a` · branch `l3-world-map-minimap` · Round 3, lane `ui-hud-map-polish`.

## What changed

The big map used to be the minimap's disc bake scaled up: blurry bokeh blobs, a neon river,
baked text that could not be read, no window chrome, no zoom. It is now a hand-painted
Classic zone map, and the disc gained the Classic icon vocabulary.

| Surface | Before | After |
| --- | --- | --- |
| Big map | 800 px disc bake stretched into a 560 px window | 1000 px / 2.5 px·m cartography pass (`src/ui/map/zoneBake.ts`): parchment base + grain, hachured valley walls, pine ridge, river with banks and dashed current, roads with shoulders and cobble joints, abbey roof + ridge, mine headframe, farm plots, south-gate towers, torn edge, compass rose, `Elwynn Forest / Northshire Valley` title bar, foot legend |
| Zoom | none | `+`/`−` buttons, three views (400 / 250 / 150 m across), view centre clamped so the window never leaves the baked field |
| Lettering | baked, unreadable, always drawn | 12 ink labels (`src/ui/map/zones.ts` `MAP_LABELS`) drawn in priority order with box declutter — a name that would collide with a quest pin or another name is not drawn at all |
| Minimap icons | baked NPC dots | live glyph set (`src/ui/map/glyphs.ts`): gold `!` offer, gold `?` turn-in, silver quest-progress dial, vendor coin, trainer spellbook, silver corpse skull over crossed bones — 3× supersampled with a baked drop shadow |
| Tracking | none | one corner button `#minimap-tracking` (`aria-pressed`), module-level toggle in `src/ui/map/tracking.ts`, default OFF; vendor/trainer icons only render while it is on, on both surfaces |
| Corpse | none | corpse captured from `RT.combat.playerDead` edges (`src/ui/map/corpse.ts`), drawn last and lifted clear of the player arrow, cleared on Release Spirit |
| Off-view objectives | none | Classic edge chevrons on both surfaces, suppressed when the objective is already visible (`d*s < centre-12` on the disc, inside the frame on the map) |

Frame rate: cartography is composed onto an offscreen layer at 15 Hz and blitted; the player
arrow and chevrons redraw at 60 Hz. No binary image assets — everything is procedural canvas.

## Bugs found and fixed on the way

1. **Zoom buttons were inverted** (`Minimap.ts`, shipped): `+` called `setZoom(zoom - 1)`
   while `ZOOMS` is metres-across widest-first, so `+` was a no-op from the default disc.
2. **Zoomed-in big map went black**: the terrain blit used the *view* extent instead of the
   *bake* extent (`viewM * s` only equals the bake at zoom 0), so both closer views sampled
   outside the painted field.
3. **Corpse marker was invisible**: it is at the player's own world point while dead, and the
   white arrow was drawn on top of it. It now draws after the arrow with a lift
   (`paintCorpseMarker`/`corpseBox` are shared by both surfaces).
4. `Path2D.addPath` is not on `CanvasRenderingContext2D` in this TS lib — the highland clip
   is built as one `Path2D` with `evenodd` instead.

## Evidence (this directory)

* `before_*` — merged lane base, bundle `index-CpoJcJtn.js`, captured with the same driver
  before any edit: **9/12 claims**, the three failures being exactly the not-yet-built
  features (`minimap tracking toggle exists`, `big map has a zoom-in control`,
  `corpse marker is live while dead`) — see `before_claims.json`.
* `after_*` — this work, bundle `index-qYi0iAts.js`, **19/19 claims pass**
  (`after_claims.json` has every claim with its measured value).
* `compare_bigmap_before_LEFT_after_RIGHT.png`, `compare_minimap_before_LEFT_after_RIGHT.png`.
* `lane_evidence/` — the coordinator's shared lane driver pointed at this worktree:
  `PASS=16 FAIL=0 UNMEASURABLE=0`, bundle asserted before measurement, character sheet,
  tooltips and Esc menu unaffected.
* `*_5b_*corpse_readable.png` is taken with the engine's `#death-overlay` hidden so the frame
  is legible; the dimmed authentic frame is `*_5_minimap_corpse.png`, and the marker claim is
  measured from canvas pixels (silver 59 → 111), not from the screenshot.

`tools/gameplay_smoke.cjs` against this worktree's served dist: **87/87 admissible, 0 console
errors, 1 UNMEASURABLE** (`game still running smoothly` — 9 fps under SwiftShader at host
load 100+, deliberately not adjudicated).

## Reproduce

```bash
npm run build
node playtests/round3/ui-hud-map-polish/world-map-minimap/drive.cjs --label after --port 4627
python3 -m http.server 4625 --bind 127.0.0.1 --directory dist &
node tools/gameplay_smoke.cjs http://127.0.0.1:4625/
```
