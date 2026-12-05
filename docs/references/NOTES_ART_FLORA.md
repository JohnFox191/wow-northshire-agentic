# NOTES_ART_FLORA.md — Real-World Flora → Stylized Build Specs (Northshire Valley)
**Explorer-R close-out pass, 2026-12-05.** Consumes the verified local photo set in `docs/references/flora/`
(6 real English/temperate photos, fetched by an earlier explorer pass; source URLs were not recorded by
that pass and are *not* re-verified here — content below is derived from direct LOOK + ImageMagick/PIL
pixel probes of the files as they sit in the repo). Canon in-game pairs: `valley_east/north/south/west.jpg`,
`abbey_valley_aerial.jpg` (probed as cross-check). Binds to `src/world/Trees.ts` + `Grass.ts`
(instance budgets **90 oaks / 140 pines / 1600 grass tufts**, per GAME_DESIGN_AND_PLAN.md §"Dressing").

Tag legend: **[M]** measured hex from a pixel probe (median of box crop), **[L]** read by eye from LOOK,
**[D]** derived/justified. All hexes `#rrggbb`.

---

## 0. Reference catalog + visual takeaways

| File | What LOOK shows | Takeaway for us |
|---|---|---|
| `flora/real_oak_winter_architecture_dulmen.jpg` (960×720) | Monumental bare pedunculate oak, low sun behind trunk, frost grass, long shadow | THE branch-architecture document: trunk → 4–6 heavy scaffold limbs at ~45 % height, every limb repeatedly forked 45–70°, crown is a **wide, flat-topped umbrella ~1.4× tree height**, fine twigs only at the very tips |
| `flora/real_oak_english_canopy_lorsch.jpg` (900×1125) | Young street oak in leaf over a brick house | Full-leaf oak = **3–4 stacked, horizontally-spread canopy "shelves"**, not a ball; foliage mass is see-through at edges; trunk straight, single, fluted |
| `flora/real_pine_scots_staplefield.jpg` (960×712) | Scots pine stand | Pines are **poles with all foliage in the top third**: 50–70 % bare bole, then 2–4 irregular horizontal branch-pads + a tufted crown; silhouette is ragged, NOT a conical fir |
| `flora/real_meadow_temperate_summer.jpg` (960×640) | Backlit long meadow, yellow hawkbit/dandelion dots, huge shade range | Meadow is a **vertical color ladder** from near-black shade to lime tips; flowers are single high-chroma dots, never blobs |
| `flora/real_hedgerow_english.jpg` (960×720) | Blackthorn hedge in white bloom beside a lane | Hedge = dense dark wall with a **lit, speckled crown line**; base merges into an lit grass verge; reads as one long continuous mass, no individual plants |
| `flora/real_oak_snag_dead_ivenack.jpg` (960×747) | Giant standing dead oak in a park, log rail around it, mown lawn | Snag language: **pale silvered trunk, splintered crown of 4–7 bare crooked arms**, root-flare at base, fallen-log satellites. It reads as a landmark from 100 m [L] |
| `valley_east.jpg` / `valley_north.jpg` / `valley_south.jpg` / `valley_west.jpg` / `abbey_valley_aerial.jpg` | WoW-engine valley renders (our canon pairs): swollen fluted oak trunks, card-leaf canopies, tan hills, dark pine grove, burned scar, arched log bridge, cobbles, wagons, pointed post-rail fences | The game's flora already *stylizes* exactly the features the real photos show — our job is exaggeration, not invention |

---

## 1. OAK CANOPY CONSTRUCTION (Dülmen winter skeleton → our 4-lobed blob)

Branch architecture measured by LOOK of the winter photo (no leaves to hide the bones):

| Feature | Real value [L]/[M] | Build rule |
|---|---|---|
| Trunk | clear trunk → first scaffold at **0.40–0.50 × total height**; trunk leans <5°, fluted | Trunk cylinder, 6–8 sides, flare skirt at base; branch-out hub at 0.45 H |
| Scaffolds | **4–6 limbs**, each leaving the hub at 45–70° from vertical, first pair nearly horizontal | Spawn 4–6 tapered limb cylinders from the hub; keep angle ≥ 45° (wide = old-oak read) |
| Forking | every scaffold forks 2-way 2–3 times, spacing ≈ 1/4 limb length | At our budget: 1 real fork, then the *canopy lobes* fake the rest |
| Crown envelope | umbrella wider than tall, ≈1.3–1.5 × height | Canopy blob cluster must be **wider than high**: lobe centers on an ellipsoid rx 3.2 / rz 3.2 / ry 1.6 m around limb tips |
| Canopy layering (Lorsch) | 3–4 flat shelves | Squash lobes vertically (scale y ≈ 0.65) and stack 2 layers → shelf read |

**4-lobed blob count justification [D]:** the Dülmen tree shows foliage would sit on 4–6 scaffold tips;
the Lorsch tree shows those tips merge into 3–4 shelf masses. So **4 squashed icosphere/box lobes**
(3 around the rim + 1 crown-top) reproduce the *silhouette* the two photos jointly define — any fewer
loses the umbrella, any more costs tris for no silhouette gain at 25–60 m viewing distance. Aerial
canopy medians [M] `#1E1F0D`/`#21250D` show the blob tops read near-olive-black; use 2-tone vertex
painting: top faces `canopySun #7FA344`, flanks `canopy #557F31`, underside `oliveDeep #38472E`.

## 2. PINE SILHOUETTE TIERS (Staplefield Scots pine)

- Bare bole fraction: 0.5–0.7 of height [L] → pole trunk, no branches below 0.55 H.
- Foliage = **2–4 horizontal pads + crown tuft**, pads at roughly 0.55 H, 0.7 H, 0.85 H; each pad =
  flattened cone/box, ragged by rotating 15–25° yaw and jittering scale x0.8–1.2 per tree [D].
- Foliage mass median [M] `#26231A`–`#28251A` (near-black green at distance) but lit pad tops read
  `#54532F`; trunk sunlit `#B89468` (that warm orange-pine bole is iconic — give pines a two-tone
  trunk: `bark #6B5138` base, top third brighter).
- NOT a Christmas tree: if the silhouette could pass for a fir, widen the bottom pad.
- Canon pair: `valley_north.jpg` dark pine grove against rock = solid near-black mass,
  median `#1D1817` [M] — pines can be very dark in shade pockets.

## 3. MEADOW COLOR LADDER (probe ladder on the meadow photo + valley cross-check)

Vertical median probes on `real_meadow_temperate_summer.jpg`, top→bottom (far→near):

| Band | Hex [M] | Role |
|---|---|---|
| far, full shade | `#0F130C` | deepest meadow shade (also forest bg `#040603`) |
| upper-mid | `#232518` | shade base |
| mid, lit right | `#3C4421` | half-lit body |
| middle band | `#19270D` | grass mid shade |
| near, lit | `#344A12` | sunlit body |
| foreground | `#283C0E` | foreground shade/lit mix |
| lit tip cluster (whole-image scan, n=3894 px) | `#708030`–`#809040` | **sunlit blade tips** |
| flower dots (n=1719 px) | `#F0D000`–`#F6D100` | dandelion/hawkbit yellow — ≈ `PAL.stormwindGold` family |

Cross-check [M] on the canon renders — the game already runs the same ladder, warmer:
understory grass `#393B0E`–`#4D5010` (valley_west/east), sunlit grass strip `#72581D` (valley_south,
very warm ochre), aerial plaza-edge grass `#3F4621`, mown-park grass `#B6B371` (snag photo).
**Ladder rule:** `grassShadow #31441F` → `grassBase #4A7A2E` → `grassSun #93A44B` exists already;
add the missing *hot* end: sunlit tuft tips tint toward `#A8B854`-class and sunlit ground patches may
push warm ochre `#8A744E` (`PAL.dirt` — matches `#72581D` better than any green). Flowers: 4–6 % of
tuft instances swap to a 2-px dot quad, yellow `#F2C800` + a few rust `#83431D` (aerial poppy-field
red median [M] `(131,67,29)`), **never** white-pink pastels.

## 4. HEDGEROW SUBSTITUTE SPEC (English hedge → our `Hedge.ts` card)

Measured [M]: shadowed face `#242F1A`; lit speckled crown `#89916C`; lit verge grass `#ACBD58`/`#95A544`.
- Game substitute = **extruded rounded box run** (2.2–3.0 m tall, 1.6–2.2 m wide along its lane),
  dark olive body `#38472E`, 2-tone cap: crown vertices `#7FA344`, plus white-speckle card strip
  (bloom) only on the sun-facing top edge.
- Hedge always stands with a lit verge strip at its foot (brightest green touches ground line) [L].
- Use as **lane enclosure, not decoration**: valley_west shows shrub-hedges only flanking the cobble
  road gateway pinch and wagon yard — never scattered singles.

## 5. SNAG / STUMP VOCABULARY (Ivenack + Dülmen + valley_east)

- Standing snag: pale silvered trunk (lit bark median [M] `#524B3C`; game version `#443833` in
  valley_east), trunk keeps its full thickness then **splits into 4–7 bare, crooked, upward arms**
  with snapped tips. Zero foliage. Root flare + 1–2 fallen-log satellites at base.
- Stump: cut face flat + flare skirt (same mesh as snag without arms).
- Palette: silver birch-grey `#8B8274` lit / `#3E362E` shade; in the burning-scar shots the snags get
  ember-orange emissive patches at the base — reserved for the Defias burn zone only.
- Snags are **way-points**: the Ivenack photo reads them at 100 m exactly like WoW uses dead trees
  as silhouetted landmarks on skylines. Place ≥1 snag visible from every road junction.

---

## 6. TEN BUILD RULES — keyed to Trees.ts / Grass.ts (budgets 90 oaks / 140 pines / 1600 tufts)

1. **Oak = hub + 4 lobes.** One shared low-poly trunk (8-sided, flare skirt) instanced with 4–6 limb
   stubs; canopy = exactly 4 squashed lobes (y-scale ≈0.65) on an rx≈3.2 m ellipsoid. 90 oaks max:
   ~55 around the valley bowl rim, ~20 grove clusters near roads, ~15 framing shots of the Abbey.
2. **Two-tone canopy vertex paint** — `canopySun` top, `canopy` flank, `oliveDeep` underside; per-tree
   random tint ±8 % brightness; never a flat single green.
3. **Oak scale jitter 0.8–1.4, yaw free, lean ≤5°.** Two hero trees (2.2×) must flank the Abbey gate
   vista exactly like the Dülmen frame — one is allowed to break budget if needed.
4. **Pine = pole + 3 pads + tuft.** Bare below 0.55 H; pads at 0.55/0.7/0.85 H with per-tree jitter;
   all 140 pines go on the **ridge rim ring** and behind the mine (rim ring ≈ 120, mine grove ≈ 20).
   No pines inside the meadow floor — the photos show pine only as stand/edge, never lone on lawn.
5. **Trunk two-tone:** bright warm top third (`#8B6A45`-class), base `bark #6B5138`; snags swap to
   silver `#8B8274`.
6. **Grass tufts 1600 = 3-billboard clusters on a jittered Poisson disc (r≈2.2 m),** banned from
   cobble/dirt splines (roads mask), dense inside a 12 m band along road *edges* and hedge feet
   (verge rule), thinned to 0 on farm crop plots (crop cards replace tufts there).
7. **Tuft color ladder by height+exposure:** shaded/low vertices `grassShadow #31441F`, mid
   `grassBase #4a7a2e`, tips tinted `grassSun #93A44B`, and only in full-sun open floor push tip
   blend to `#A8B854`. Wind: single sine in vertex shader, amplitude scaled by vertex height.
8. **Flowers are sparse high-chroma dots:** 5 % of tuft instances carry a 2-tri dot card, `#F2C800`
   yellow + 15 % of those rust-red `#83431D`; clusters (3–7 dots) not confetti — matches both the
   meadow scan and the aerial red-flower strip.
9. **Hedges are lane walls:** continuous instanced box runs (segments ≤6 m following spline tangents)
   only at: cobble gateway pinch (0,28 → plaza), farm loop west of (-72,42), wagon yard. Lit-cap +
   lit verge foot, dark face `#38472E`-`#242F1A`.
10. **Snags as landmarks:** 5–7 standing snags + 8–10 stumps total, one per road junction / vista
    anchor (bridge, west gate vista, mine approach, wolf spot, burn-zone edge). Snag arms must be
    readable against sky — place on ridges or road notches, not inside canopy.
