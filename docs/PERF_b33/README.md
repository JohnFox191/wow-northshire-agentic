# B33 — polka-dot ground artefact (both hero floors fixed)

**Build provenance: branch build of `perf-render`** (before = `81d41e6`-base, after = this commit).
Two SEPARATE textures had the same defect: a regular grid of small pale stones on a gray ground,
which tiles into a polka-dot bath-mat read. Both were mine (ProceduralTextures.ts), both fixed.

## 1. The cobble plaza (Abbey courtyard) — `cobble()` atlas tile
Root cause: stones drawn as near-uniform rounded ellipses on a tight `cell=16` grid with big mortar
gaps (`abbey_cobble_before_polkadot.png`). Fix: packed, varied stones — `cell` 16→19, size 80–102%
of cell (stones touch → thin legible joints, not floating dots), ±2 px jitter, ±0.45 rad rotation,
5-tone variation, more grit. Plus the abbey plaza disc consumer tile-scale raised 2.1→2.8 m/tile
(~1.6× effective stone size). Reads as cobble close (`abbey_cobble_after_packed.png`) and stays
legible — not mush — at the ~9 m approach (`abbey_cobble_after_approach.png`).

## 2. The mine portal yard — `paveD` terrain paving-detail texture
The mine yard is NOT the cobble tile: it is open terrain whose paved mask is high (mine road +
scared-earth patch), so the splat shader blends the `paveD` paving detail onto it. `paveD` had the
identical defect — stones only 34–44% of a jitter-free `cell=21` grid → dots (`mine_yard_before_polkadot.png`).
Fix: same treatment — packed to 62–82% of cell with a thinner joint, ±2 px jitter, wider tone spread
(150–242 vs 168–242), so the paved ground reads as packed pebbles that thin naturally toward grass
(`mine_yard_after_packed.png`). The dirt road and grass are unaffected (low paved mask ⇒ detail is
subtle there) — confirmed in the abbey approach shot where the worn dirt path is unchanged.

**Zero new draws for both** (same atlas tiles / same splat detail, same materials, same mesh count).
Verified by eye at close + approach distance on both floors.
