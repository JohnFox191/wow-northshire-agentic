# NOTES_FARM_HOMESTEAD.md — West Farm Quadrant: fences, fields, farmhouse, watchtower
**Explorer-R gap-fill pass (re-run after prior session died with zero artifacts), 2026-12-05.**
Binds `src/data/layout.ts` → `LANDMARKS.farmPlots (-72,42)`, `ROADS.farmW` (wRoad run
(-8,24)→(-30,30)→(-58,38)→(-72,42)→(-100,36)→(-130,30)), `LANDMARKS.westbrookTower (-205,55)`.
All new downloads verified valid (`identify` + LOOK), ≤250 KB, in `docs/references/farm/`.
Probes = per-channel median of box crops [M]; human scale ref = 1.7 m.

## 0. Reference catalog

### Local canon (in-repo, probed/LOOKed this pass)
| File | Takeaways |
|---|---|
| `westbrook_road.png` | THE fence-lane hero shot: cobble road to the garrison gatehouse; **foreground = chunky log post + 2 round rails, split-pole gatepost with crossbar and plank notice board painted with kobold pictogram**; flower field (orange-red dot mass) between fence and road; shrub-hedge lumps; two haystack/wagon props right; blue-roof stone garrison behind |
| `westbrook_garrison.jpg` | Garrison massing: 2 square towers + gate hall, **stone ashlar + timber lintel bands + blue shingle pyramidal roofs with exposed timber corbels under the eaves**; low post rails and a toppled wagon at the foot; lion statues. This is the *roof-color canon* for any Stormwind-side tower: **blue, not grey** |
| `valley_west.jpg` | The farm/homestead quadrant language: covered wagons (tile roofs on wagons!), pointed-post 2-rail fences flanking the cobble, dirt farm lane branching off, wagon-wheel prop, mown flower-grass, shrub hedges. Medians [M]: trunk bark `#362D0D`, understory grass `#393B0E`, cobble `#4D4D3B`, wagon roof `#393718` (tile in shade) |
| `map_northshire_valley.jpg` | Official zone map: the **west loop road** leaves the Abbey SW and rings fenced paddock shapes (the L-shaped enclosures mid-west) before turning NE — that loop is our `farmW` + `farmPlots`; tower sits beyond the west rim in the hills |

### New Commons fetches (this pass; verified valid JPEGs, CC-licensed, attribution below)
| File | Source | License | Takeaways |
|---|---|---|---|
| `farm/farmhouse_timber_thatch_chrishall.jpg` (100 KB) | commons.wikimedia.org/wiki/File:An_old_farmhouse_near_Chrishall_church_-_geograph.org.uk_-_1422657.jpg | CC BY-SA 2.0 | Picture-book English farmhouse: **steep hipped thatch (~50°) with thick rolled eaves and eyebrow thatch over the door; black timber grid + white plaster infill; brick plinth + brick chimney; low brick garden wall at the lane fork** |
| `farm/fence_postrail_oak_gate.jpg` (206 KB) | commons.wikimedia.org/wiki/File:Post_and_rail_fence_-_geograph.org.uk_-_2732067.jpg | CC BY-SA 2.0 | Post-and-rail anatomy: square-sawn posts ~1.2 m, **3 rails**, hinged plank gate leaning against an oak; weathered wood + heavy moss on the north faces; fence hugs a hedge line with a field gap/gate at the lane |
| `farm/wheat_ripe_rows.jpg` (95 KB) | commons.wikimedia.org/wiki/File:Ripe_wheat_field_-_geograph.org.uk_-_945885.jpg | CC BY-SA 2.0 | Wheat field texture at scale: no individual plants beyond ~15 m — it becomes **a granular gold weave with 2 curved tramlines**; far edge dissolves warm→green at the hedgerow; lone oak breaks the field corner |
| `farm/watchtower_limes_wood_stone.jpg` (114 KB) | commons.wikimedia.org/wiki/File:Holzwachturm_am_rätischen_Limes_(Rekonstruktion)_-_Wp12_77.jpg | CC BY-SA 3.0 | Stockade tower recipe: **square stone base (~¼ height) → weathered horizontal-clapboard wooden shaft → small shuttered window high → low-pitch timber hip roof with deep overhang**; corner posts run full height |
| (candidate NOT shipped) Wattle hurdle under construction, CC BY-SA 3.0 | commons.wikimedia.org/wiki/File:Wattle_hurdle_under_construction.JPG | — | LOOKed and useful (wattle = upright stakes bound every ~20 cm with woven split hazel, panel ≈1.2 m tall), but the 4-slot cap goes to the fence type the game actually renders (post-and-rail). Wattle spec kept as text in §1 |

## 1. Fence-lane construction (the farm loop's spine)

Measured/derived from `fence_postrail_oak_gate.jpg` + `westbrook_road.png` (WoW version) [D/M]:
- **Post**: square-sawn 0.14–0.18 m, height 1.10–1.30 m, **top chamfered 45°** (sheds rain; the WoW
  posts in valley_west are the pointed-stake variant — use pointed for paddock interiors, chamfered
  square for the lane). Set depth ≈0.25 H.
- **Rails**: 2 (paddock) or 3 (lane/gate approaches), section ≈0.10×0.16 m, span **2.4–3.0 m between
  post centers**; rail ends tenoned through the post (WoW version: rails notched *onto* post faces —
  cheaper and reads the same). Top rail at 0.95–1.10 m, gaps ~0.28 m.
- **Gate**: at every lane break (farmPlots entry on farmW, paddock necks): 2 taller posts (1.5 m) +
  1.2–1.5 m hinged plank leaf or **swing-open gap flanked by leaning rails** (both shown in refs;
  the leaning-rail gap is free geometry and very WoW).
- **Colors** [M→stylized]: weathered lit wood `#6E5638`→ push to `PAL.woodOak #7A5A33`; shaded
  `#3E3C1F`→ `PAL.woodDark`; **moss patches on post bases / north rails: cards tinted `#6E7A2E`**
  (measured lit-moss cluster `#989F37`) — moss on ≥30 % of lane posts kills the "lego fence" look.
- **Wattle substitute** (garden/hubby strip only, e.g., farmhouse yard): 1.2 m panel, 2.0 m wide,
  upright stakes 0.10 m spacing bound with horizontal weave — implement as ONE textured/striped card
  box with a dark frame, not strands.
- **Lane rule**: fence runs as a pair with the road (fence on one side, hedge on the other) — exactly
  like westbrook_road — and bends with the farmW spline tangents, segments ≤6 m.

## 2. Farm plot vocabulary (furrows vs crops vs fallow)

Three plot states, all as **low relief quads painted on the terrain + crop-card instances** at
`farmPlots`:
1. **Crop (wheat)** — the hero state. Color ladder [M] overcast photo → stylized (×≈1.4 sat):
   near ear `#827B66`→**`#B8935A`**, mid canopy `#A1967A`→**`#C9A96A`** (≈ `PAL.hay #C2A15A` ✓),
   far dissolve warm→hedgerow green; tramlines: 2 curved darker streaks (luma ×0.8, hue toward
   `PAL.soil`) 1.8 m apart pair, entering from the plot's gate corner and bowing to the center —
   cheap curve decal, huge realism/KB ratio. Crop cards: 0.9 m tall crossed quads, 4–6 rows per plot
   aligned to the plot's long axis, row pitch 0.8 m, tips tinted `#D8BC78`.
2. **Furrows (tilled)** — parallel ridges: 3–5 ridged strips, pitch 0.6 m, `PAL.soil #473817` with
   every-other ridge vertex-lift 6 cm + `PAL.dirt #8A744E` on ridge crowns; no cards. Reads as "just
   planted".
3. **Fallow / grazed** — short mown grass: grass mask density ×0.35, tint pushed to measured mown
   park tone `#B6B371`-class desaturated `#8E9354`, scatter 2–3 manure/dirt patches (`PAL.soil`) +
   a stone or two.
Plot grammar: rectangles 12–20 m × 8–14 m, **not grid-aligned** — each rotated 5–20° to the farmW
spline; 3–5 plots visible from the lane: 2 wheat, 1 furrows, 1 fallow (readable variety triangle).

## 3. Farmhouse primitives (3-primitive budget)

From `farmhouse_timber_thatch_chrishall.jpg`, overcast medians → stylized targets [M/D]:
1. **Body box**: 8 m × 5 m footprint, wall 2.3 m; plaster `#706B6B` (overcast!) → stylized warm
   `#DCD6C6`; **timber grid = 0.12 m black beams `#2A2622`** (measured dark-timber cluster `#2D2D2D`):
   corner posts + mid-studs every ~1.2 m + 1–2 horizontal braces — draw as 4-sided slim boxes,
   only on the 2 road-facing walls.
2. **Roof prism**: **hipped, pitch ≈ 50°** (thatch silhouette is tall and rounded — steeper than our
   tile roofs), eaves overhang 0.4 m with a rolled (half-cylinder) eave edge; thatch `#696664`
   overcast → stylized **`#8A7A5E` warm** (keep it *under* the roofTile reds so the Abbey/wagons stay
   the red accent). Eyebrow thatch hood over the door = 1 small extra half-prism.
3. **Chimney + plinth**: brick plinth band 0.4 m high (`#757677` overcast → `#9C7A62`), ridge chimney
   0.8 m sq, +1.5 m above ridge, with 2–3 course cap.
Orientation: gable/hip end to the lane, 45° yaw to the farmW approach so the player sees the classic
diagonal ¾ view at ~25 m (the photo's own camera angle). Yard = 10 m gravel apron (gravel median
`#AFABA7` → keep close to `PAL.cobble #9A968C`), 2 props minimum (trough + log pile).

## 4. Guard/watch tower — 3-primitive recipe (`westbrookTower`)

Hybrid of the Limes stockade tower (structure) + westbrook_garrison (color canon):
1. **Stone base prism**: 3.6 m sq, 2.6 m high, battered walls (scale top ×0.92), `PAL.stoneMid`
   with measured stone-granite warmth `#777261` allowed in sun.
2. **Wooden shaft**: 3.2 m sq, 5.0 m high, horizontal clapboard read via 4 recessed wall bands;
   clapboard grey `#6C6963` → stylized `#7A6F60`; **one shuttered window near the top** (2nd storey
   in the Limes ref, eye-level in WoW towers) + 2 corner posts full height.
3. **Roof**: low-pitch (≈28°) square hip/pyramid, **deep 0.7 m overhang on exposed timber corbels**,
   color **Stormwind blue** (`PAL.bannerBlue #2F4E9C`, brighter face toward sun) — per garrison
   canon; do NOT grey-roof it. Total ≈ 10.5 m.
Placement: `westbrookTower (-205,55)` is **outside the west rim (rim.w -165) and outside bounds**
→ build it as a **facade-only silhouette** (3 primitives, single-sided front + one flank face),
anchored on a spur of the rim hill at z≈55, visible through/over the west rim gap at the end of the
farmW lane: the lane's dead-end reward framing with `wRoad (-130,30)` as the mid-ground. Fog will
flatten it to ~`#8DA0B8`-slate — the blue roof keeps the read.

## 5. Prop inventory (human-scale sizes, instanced or merged)

| Prop | Size (m) | Notes / where |
|---|---|---|
| Fence post+rail segment | post 1.2 h; rail span 2.7; lane has 3 rails | entire farmW lane + paddock rings |
| Gate post pair | 1.5 h | farmPlots neck (-58,38), lane forks |
| Leaning-rail gap | 2 rails at 35° | "entered by field" reads, 2 per plot |
| Wheat crop card (crossed quads) | 0.9 h | rows only; 4–6 rows/plot |
| Furrow ridge strip | 0.6 pitch, 0.06 lift | furrow plots |
| Haystack (rounded cone) | 3.0 dia × 2.6 h | 2 in plot yard + 1 by lane; `PAL.hay` |
| Haywheel (disk + 8 spokes) | 1.4 dia | 1–2 in yard (valley_east/aerial show cart wheels lying) |
| Farm wagon (covered) | 3.6 L, wheels 1.2 dia, hood 2.2 h | 1 parked at farmhouse; 1 toppled by tower vista (garrison ref's wreck) |
| Barrel / crate | 0.8 h / 0.7 cube | 2+2 yard group |
| Trough | 1.6×0.6×0.5, water card inside | near gate + farmhouse apron |
| Log pile | 2.0×0.8×0.8 (3 stacked cylinders) | farmhouse wall |
| Signpost (lane fork) | 2.2 post, 0.5 plank arms | at (-30,30) fork: "Northshire Abbey → / Westbrook Garrison ←"; garrison sign-board style with painted pictogram plank |
| Stone cairn | 0.8 h | field corners, 1–2 |
| lone field oak | reuse Oak hero ×1.2 | field corner breaker (wheat photo's own device) |

## 6. TOP-10 PLACEMENT RULES (keyed to layout.ts)

1. **Read order**: walking farmW from the Abbey gate, the player sees, in order — lane fence pair
   (from -30,30), first wheat plot (-58,38), **farmhouse at (-72,42) at 45° yaw** (plot centroid key
   IS the farmhouse yard anchor), plots cluster behind it, tower vista dead-ends the lane.
2. **Farmhouse sits at `farmPlots` (-72,42) with its gravel apron opening toward the road's incoming
   tangent** (from (-58,38)); plots radiate W and N of it; nothing taller than 2.5 m within 15 m.
3. **Fences trace the farmW spline on its south side only** (post centers = spline offset +3.5 m
   normal), except one paired paddock ring at (-100,36) where the map loop shows enclosures; total
   ≈ 70–80 rail instances (fits the fence instance budget with vineyard trellises).
4. **Plots never touch the road**: 4–6 m verge strip (taller grass + flower dots per NOTES_ART_FLORA
   rule 8) between fence and crop — the verge IS the lane's green frame.
5. **2 wheat + 1 furrows + 1 fallow plot**, each 12–18 m, rotated 5–20° off the spline direction,
   shared corner post clusters — asymmetry, never a grid.
6. **Every plot has exactly one gate opening onto the lane** (taller posts + leaning rails), and the
   farmhouse gate answers the nearest plot gate across the lane (pair them every time).
7. **Tower vista**: from (-130,30) the lane bends to show **exactly one** silhouette — `westbrookTower
   (-205,55)` facade-only on the rim spur; keep a sight-corridor: no tree taller than 8 m within the
   triangle (-130,30)-(-165,45)-(-165,65); put 1 snag (flora rule 10) at (-140,34) to frame it.
8. **Wattle/garden cards only inside the farmhouse yard** (≤3 panels), post-and-rail everywhere else;
   hedge card runs only at the yard corner and the (-30,30) fork (flora rule 9).
9. **Prop clustering rule**: props come in groups of 2–3 with 1–4 m gaps hugging the farmhouse yard
   and plot gateposts (wagon+haywheel+trough; barrel+crate+logpile); zero props floating mid-plot;
   total farm prop instances ≤ 120 (shared with vineyard trellis budget).
10. **Burn-in the farm color contract**: crop golds stay `PAL.hay` family (never yellow `#F2C800` —
    that's the flower dot), timber stays `woodOak/woodDark` + moss `#6E7A2E` cards, tower roof stays
    Stormwind blue, everything else takes the NOTES_SKY §6 warm/cool vertex split — so the farm reads
    as Elwynn by color even in fog silhouette.

*Attribution for the four `farm/` images: respective Commons pages (listed §0), authors are the
geograph.org.uk / Wikimedia uploaders credited on those pages; CC BY-SA 2.0/3.0 — keep credit in
any public art dump.*
