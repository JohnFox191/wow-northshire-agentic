# NOTE — triangle/overdraw budget: `Kit.twoSided()` is a hidden 2× cost

From lane **perf-abbey-lod** (perf: raise Abbey fps by cutting root draw cost), 2026-12-05.

## What I measured here, on my own files

The dressing set (oak leaf cards, pine crowns, bushes, grass) was built as `twoSided()` crosses
whose materials are **already `side: THREE.DoubleSide`** (`src/world/Mats.ts:53-56`,
`src/world/Kit.ts:102-107`). Switching the dressing to single-winding cards (12 tris → 6 per
cross, 2 → 1 per quad) with the same `DoubleSide` material changed the look not at all and cut
**30 % of the whole scene's triangles** — 144k → 101k/frame at the Abbey gate. I did **not**
touch `Kit.twoSided()` or any file of yours: `Kit.ts` is shared and four call sites besides
mine use it, so its semantics are your decision.

## Why it is free (falsifiable)

`three.js` `normal_fragment_begin` flips the geometric normal with `gl_FrontFacing` for
`DoubleSide` materials, and these cards are unlit/`MeshLambertMaterial` (no `flatShading`):
the flipped duplicate renders pixel-identical to the original. But both windings rasterise the
same screen area and `DoubleSide` disables back-face culling, so **every leaf/grass/vine pixel
runs the alpha-tested Lambert shader twice**. A single-winding card + the same 2-sided material
is a guaranteed halving of that card's overdraw, with zero art change.

## Measured fill attribution at the Abbey gate hero pose (this branch, `?tier=low&scale=0.65`)

Per-frame overdraw layers/px by hide-ladder (exact per-frame geometry census, not fps):

| system | layers/px of the 17.5 total | note |
|---|---|---|
| **abbey (the building itself)** | **8.8** | the hero frame's #1 cost: at ~55 % screen coverage the nave/transept stack draws ~16 surfaces per pixel (both wall skins, inner+outer roof, floor, tiers, dome ×2 via `twoSided`, lancet/rose glass) |
| terrain (chunked) | 3.4 | far hills, mostly early-Z-rejected opaque |
| river + vineyard + mine | 2.4 | vine crosses ×`twoSided` |
| dressing (my set, post-LOD) | 1.9 | was ~7.2 on `origin/main` |
| sky dome | 1.0 | one full-screen pass — worth trying an unlit `MeshBasicMaterial` dome |
| formaProps, roads | ≈ 0 | fine |

**If the Abbey building halves its 8.8 layers (single-winding dome/glass, cull the inner roof
and the far wall skin where the outer one is opaque, drop the nave floor from outside views),
that is worth more at this pose than everything else combined.** That geometry is your file;
my lane cannot reach it without editing `Abbey.ts`, which is not mine.

## For the ART lane (your files — untouched by me)


Highest-value sites, biggest first (counts at `?tier=low`, scene census on this branch):

| site | what | why it matters |
|---|---|---|
| `src/world/Vineyard.ts:168` | `crossCard(1.45, 1.32)` vine stocks | instanced field across the whole valley floor |
| `src/world/Vineyard.ts:194` | `twoSided(PlaneGeometry(.72,.95))` grape clusters | doubles each stock's card cost |
| `src/world/Vineyard.ts:215` | grass field crosses | ~15 layers/px of overdraw in the approach view |
| `src/world/River.ts:254,263` | reeds, river bushes | line the main walk road |
| `src/world/Abbey.ts:350` | garden box bushes (`twoSided(PlaneGeometry)`) | sit *inside* the Abbey gate-frustum hero view |
| `src/world/Abbey.ts:626` | `twoSided(...SphereGeometry...)` tower dome | interior faces are never seen through the opaque dome |

A working version of the pattern is in `src/world/DrawBudget.ts` (`crossCards`, `mergeCards`) —
copy the idea, not the file, if you want it in your own scene code.
