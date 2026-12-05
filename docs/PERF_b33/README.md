# B33 — polka-dot ground artefact

**Build provenance: branch build of `perf-render`** (before = `81d41e6`-base, after = this commit).

## Fixed: the cobble plaza (Abbey courtyard)
Root cause was the shared `cobble()` atlas tile: stones were drawn as near-uniform rounded
ellipses on a tight `cell=16` grid with big mortar gaps → a polka-dot bath-mat read (seen in
`abbey_cobble_before_polkadot.png`). Fix = packed, varied stones: `cell` 16→19, size 80–102%
of cell (stones touch → thin legible mortar joints, not floating dots), ±2 px position jitter,
±0.45 rad rotation, 5-tone variation, more grit. Plus the abbey plaza disc consumer tile-scale
raised 2.1→2.8 m/tile (~1.6× effective stone size). Result reads as a cobble/pebble pavement
close (`abbey_cobble_after_packed.png`) and stays legible — not mush — at the ~9 m a player
stands on approach (`abbey_cobble_after_approach.png`). Zero new draws (same atlas tile, same
materials, same mesh count).

## Open: the mine portal yard (a SECOND, separate dot source)
After the cobble fix the abbey courtyard is clean but the mine yard still dots
(`mine_yard_still_open.png`), so it is NOT the cobble tile. A world-bbox query at (8,-95) shows
the ground there is a Kit `mine_1`/`mine_2` merged box with a 128-px atlas-tile map at repeat
(1,1) — a different tile. `flagstone`/`caveRock`/`spoil`/`shingle` are ruled out (they draw
rectangles / strata / random grit / rectangles, not a dot grid). Isolating which atlas tile the
mine-yard Kit box uses is the remaining step; same treatment (jitter + pack) will apply once
identified. Not shipped as fixed to avoid claiming a false green.
