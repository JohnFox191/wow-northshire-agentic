/**
 * RoadMarkers — valley wayfinding + edge dressing: signposts, stone boundary
 * walls, fences/bridges, wolf den rocks (lane world-landmarks-forma, family `road`).
 *
 * ASSETS: public/models/landmarks/road/*.glb (sources + quad renders live in
 * docs/references/forma/{src,renders}/landmarks/road/ — one `forma eval --strict --scene`
 * command per file, see each .forma header).
 * OWNERSHIP: this file belongs to the forma-road-markers L3 worker; shared placement
 * semantics live in ./PropTable.ts and are frozen. Do not duplicate existing
 * FormaProps.ts rows (waygate_arch, timber piles, well) or block road splines
 * (ROADS in src/data/layout.ts) with solid walls — props never need collision here.
 *
 * ── HOW EVERY COORDINATE IN THIS TABLE WAS OBTAINED ──────────────────────────────────
 * Nothing below is eyeballed. A probe bundled the game's OWN maths (esbuild over
 * src/world/Terrain.ts `groundHeight`/`riverHalf`/`nearestRoadInfo`, src/world/River.ts
 * `waterY`/`BRIDGES`, and src/world/Vineyard.ts's row/barn placement verbatim) and
 * grid-searched every site, keeping only candidates that pass ALL FOUR hard rules:
 *
 *   1. ROAD CLEARANCE - the model's TRUE footprint box (its .glb POSITION min/max, not an
 *      assumed radius) is sampled at 15 points (five stations along its run x both edges and
 *      the centre line) and EVERY point must be >= width/2 + 3.25 m from EVERY `ROADS`
 *      polyline: 3 m beyond the carriageway plus a 0.25 m corner margin. Roads are 5-7 m wide
 *      and `abbeyPlaza` is 16 m, so this is ">= 3 m BEYOND the carriageway", never on it.
 *      Checking corners rather than centres is what caught seven rows whose CENTRE cleared
 *      while a corner did not: a 4.14-4.26 m wall/fence or a 1.5 m fingerpost reaches ~0.5 m
 *      further than its centre does. The limiting road and the measured worst-corner margin
 *      are in every tag (worst across the table: +0.25 m). Measured footprint half-extents
 *      (m, x by z): signpost_4way 0.74 x 0.88, signpost_single 0.51 x 0.58,
 *      stone_boundary_wall 2.07 x 0.46, field_fence 2.13 x 0.35, wolf_den_rocks 1.86 x 1.97.
 *   2. DRY - nothing may stand where a walker would see it in the water: every footprint
 *      sample must be >= riverHalf(z) + 1.2 m from `RIVER_PATH`. Worst measured across the
 *      table: +10.38 m (the wolf den at 22,-42 sits on the bench above the gorge, not by the
 *      water). The footbridge below is refused for the same reason in reverse: a deck there
 *      would stand over open water with its ends in the channel.
 *   3. RELIEF - max-min of the LIVE `ctx.y` surface across those same 15 samples <= 0.14 m
 *      (signposts), <= 0.20 m (walls/fences), <= 0.34 m (dens). This is the rule that matters
 *      because `y:'ground'` samples ctx.y at the row's CENTRE only: relief along a 4 m run is
 *      exactly what would make a wall float. It is measured against `ctx.y` from the RUNNING
 *      page, not against the bare `groundHeight` heightfield, because ctx.y also carries every
 *      structure the world draws (bridges, decks, plaza slabs). The offline heightfield and the
 *      live surface agree to <= 0.01 m on 15 of 17 rows - and disagree by 60x on the 16th: the
 *      east-road waymarker read 0.02 m offline and 1.274 m live, because its SW corner
 *      straddled the edge of the footbridge deck (live 1.45 on the deck vs 0.19 on the ground at
 *      x~20.5). It was re-solved 0.79 m south onto bare ground, where live relief is 0.02 m and
 *      the struct lift is 0.000 m. A candidate is therefore only admissible if it is level AND
 *      not standing on a structure (|ctx.y - groundHeight| <= 0.35 m at every sample) - "flat"
 *      at y +1.45 would otherwise mean "on somebody's bridge deck". Worst live relief now in
 *      the table: 0.121 m (the fingerpost, whose box includes its arms, so its post base sees
 *      far less). Per row in its tag.
 *   4. NO CLASH - >= (measured shipped-model circumscribed radius) + 0.7 m clear, at every
 *      sample, of every row that already stands: the outdoor `FormaProps.ts` rows, with radii
 *      MEASURED from their own .glb boxes (northshire_haybail 1.09 m, northshire_well 1.68 m,
 *      eastvale_log_pile 1.87 m, defias_camp 2.41 m, kobold_camp_pack 3.23 m), the two
 *      procedural footbridges in River.ts `BRIDGES`, ABBEY.gate and the spawn point, plus
 *      >= 2 m from every Vineyard trellis row segment and >= 3 m from the Vineyard barn AABB
 *      (both re-derived from Vineyard.ts). Worst measured: +0.73 m (a wall segment standing
 *      3.4 m off the hay bail at (-70,36)).
 *      This set is not static: it now includes EVERY row of EVERY sibling landmark family that
 *      has merged into the lane (AbbeyYard, MineProps, Vineyards - 42 landmark rows plus the 16
 *      shipped FormaProps rows in total, their `x: M.x - 5.5`-style coordinates resolved through
 *      each file's own consts, so they mean what the game means). That re-audit is what found
 *      row 15 losing its site: Vineyards placed `defias_raid_camp` at (104.0,51.5) after this
 *      row was written, leaving -2.67 m, so the fence moved 3.50 m south along its own bearing.
 *      The lesson kept as a rule: a landmark row is never "done" at merge time, only at re-audit
 *      time against whatever the lane has become.
 *
 * End joints are not overlaps any more: rows 6/7 and 9/12 used to be described as a "0.06 m
 * butt joint" and a "0.20 m T-joint", but those were distances measured ALONG the run's
 * centreline. Measured box-to-box with an exact oriented-rectangle gap they were interpenetrations
 * of 0.05 m and 0.77 m, so both segments were slid along their own bearing (0.15 m and 0.89 m)
 * until every row-row gap in the table is positive: the worst is now +0.09 m. Nothing in this
 * table needs an approved exception, and the audit refuses any row whose rectangles overlap.
 *
 * Reading the tags: `CLR` is the margin beyond the APPLIED bar (width/2 + 3.25 m, i.e. the 3 m
 * rule plus the 0.25 m corner margin), so `CLR +0 m` means the bar is met exactly, not that the
 * row is on the road. Measured against the 3 m rule itself the worst corner in the table is
 * +0.25 m clear. `REL` is relief on the LIVE ctx.y surface, `structure lift` is |ctx.y -
 * groundHeight| (proof the prop is on ground and not on a deck), `occupancy` is the margin past
 * a foreign prop's measured radius + 0.7 m, and `sibling gap` is the oriented-box gap to the
 * nearest of my own rows.
 *
 * Every row also carries its measured ctx.y-equivalent (`groundHeight` at that exact
 * point) so the grounding audit can diff it against the live `ctx.y` sample.
 *
 * ── THE TIMBER FOOTBRIDGE IS DELIBERATELY NOT PLACED (measured SKIP) ─────────────────
 * The contract allows reusing the shipped `timber_footbridge.glb` as an `absUrl` row at a
 * real crossing, datum = DECK CROWN, span tracking local -Z. The only crossing near the
 * vineyard road is where that road's own spline starts IN the channel: (50,44) is a vertex
 * of BOTH `ROADS.vineyard` and `RIVER_PATH`. Rebuilt on the CURRENT tree (probe bundles
 * Terrain.ts `groundHeight`/`riverHalf`/`riverDist`, River.ts `waterY`/`BRIDGES` and
 * layout.ts `RIVER_PATH`/`ROADS` - the same files the game renders from), at the nearest
 * centreline station (49.9,44.2):
 *
 *   riverHalf(z)                                    5.66 m  -> 11.3 m of open water
 *   waterY / rendered ribbon (waterY + 0.1)          -3.72 / -3.62
 *   riverbed at the centreline                       -4.54
 *   ground at +-4.5 m along the span axis            -4.61 / -4.46
 *   => bank minus ribbon                             -0.99 m   (a crossing needs >= -0.15)
 *
 * The model's grammar (docs/references/forma/src/timber_footbridge.forma and the committed
 * .glb box: 7.5 m span between springings, deck ends 1.15 m below the crown, abutment feet
 * 1.88 m below it, structure reaching +-5.03 m) cannot work anywhere in that reach. To clear
 * the ribbon by 0.20 m at its own lowest deck point the crown must sit at -2.27, which puts
 * the DECK ENDS at -3.42 - 1.19 m ABOVE dry ground at +-4.5 m - and leaves 0.46 m of air
 * under the abutment feet: a floater on both banks, with its ends standing in open water
 * because 11.3 m of channel is wider than a 7.5 m span. Scanning the whole river (z from
 * -140 to 160) the best bank-minus-ribbon margin anywhere is +0.05 m at (19.1,87.8) on a
 * 0.5 m grid (+0.06 m at (26.6,82.4) on a 1 m grid) - and (19.1,87.8) is 3.6 m from the
 * ALREADY SHIPPED procedural footbridge at (16,86), i.e. a duplicate of a crossing the game
 * already has, not a new one. Both shipped crossings survive only because they are 12 m
 * spans whose abutments stand IN the flooded mud flat - at (40,-6) the ground at +-3.75 m is
 * -4.56/-4.18 against a ribbon of -2.14, at (16,86) it is -4.77/-4.50 against -3.52, so
 * 2.0-2.4 m of their "banks" are underwater. That is a different grammar from this model and
 * cannot be borrowed by it. So the row below stays commented out rather than shipping a
 * bridge that floats, which is what the contract's own grounding rule requires.
 *
 *   // { absUrl: '/models/timber_footbridge.glb', x: 49.9, z: 44.5, rotY: <flow normal>,
 *   //   y: 'ground', yOff: 2.25, tier: 'full', tag: 'SKIPPED: deck ends would stand 1.19 m
 *   //   over dry ground with 0.46 m of air under the abutments, and 11.3 m of channel is
 *   //   wider than the 7.5 m span - see the measured SKIP block above' },
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';

/**
 * THE PLACEMENT TABLE (filled by forma-road-markers). All rows `y:'ground'`: nothing here
 * is floated, nothing guesses a height. Tier policy from the lane contract: NO 'minimal'
 * rows at all (the boot tier stays at parity with the shipped set), signposts 'low' so
 * they are on the player's first 60 s walk from the spawn at (-12,52), walls/fences split
 * 'low'/'full', dens 'full'.
 *
 * Tag legend: CLR = worst measured clearance beyond the carriageway edge; REL = measured
 * relief across the footprint; y = measured groundHeight at the row's centre.
 */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- WAYFINDING: the four decision points of the valley ---------------------------
  // The crossroads fingerpost is the FIRST thing this pack is meant to be seen doing:
  // it stands on the east shoulder of ABBEY.gate (0,28), 27 m down the spawn sightline
  // from (-12,52). rotY = pi points the long primary arm NORTH, so the four boards read
  // Abbey + Echo Ridge (both due N from here), Goldshire (S), Eastvale/Vineyards (E) and
  // the Westbrook plots (W); the arms are 90 deg apart by build, which is why Abbey and
  // Echo Ridge deliberately share the north arm instead of forcing a wrong bearing.
  { url: 'signpost_4way', x: 7.65, z: 34.75, rotY: 3.142, y: 'ground', minTier: 'low',
    tag: 'crossroads fingerpost, east shoulder of ABBEY.gate (0,28) — CLR +0 m at every corner of the measured footprint box (limiting road abbeyPlaza), REL 0.121/0.14 m on live ctx.y, structure lift 0 m, water +33.35 m, occupancy +5.37 m (abbeyGate), sibling gap +39.07 m (signpost_single), y 0.141' },
  // farmW fork (-30,30): primary arm WNW down the farm road toward farmPlots (-72,42),
  // second arm 90 deg off it (SSE) reads as the plot frontage.
  { url: 'signpost_single', x: -31.65, z: 23.85, rotY: -1.090, y: 'ground', minTier: 'low',
    tag: 'waymarker at the farmW fork (-30,30), south shoulder — CLR +0 m at every corner of the measured footprint box (limiting road farmW), REL 0.057/0.14 m on live ctx.y, structure lift 0.001 m, water +70.59 m, occupancy +21 m (weapon_rack), sibling gap +31.35 m (stone_boundary_wall), y -0.196' },
  // mineN spur (2,-58): primary arm due N to the Echo Ridge portal (8,-95), second arm W
  // into the wolf country (wolfSpot1 -44,-55).
  { url: 'signpost_single', x: 8.35, z: -57.35, rotY: 3.142, y: 'ground', minTier: 'low',
    tag: 'waymarker at the mineN spur (2,-58), east shoulder — CLR +0 m at every corner of the measured footprint box (limiting road mineN), REL 0.006/0.14 m on live ctx.y, structure lift 0 m, water +23.89 m, occupancy +21.98 m (kobold_camp_pack), sibling gap +17.07 m (wolf_den_rocks), y -0.363' },
  // east road fork (22,4): primary arm WSW back to the Abbey gate, second arm ESE down
  // the east road to the river crossing (riverBridgeE 40,-6) and the Eastvale blockade.
  { url: 'signpost_single', x: 21.80, z: -4.35, rotY: -0.870, y: 'ground', minTier: 'low',
    tag: 'waymarker at the east road fork (22,4), north shoulder — CLR +0.54 m at every corner of the measured footprint box (limiting road east), REL 0.02/0.14 m on live ctx.y, structure lift 0 m, water +14.74 m, occupancy +6.59 m (abbey_altar), sibling gap +35.02 m (wolf_den_rocks), y 0.189 — position history: 0.40 m off the lane by the corner audit, then 0.79 m further south by the LIVE-SURFACE audit, because ctx.y carries the footbridge deck here and the board straddled its edge (live 1.45 on the deck vs 0.19 on the ground = 1.274 m of relief across a 1.02 x 1.16 m footprint, where the offline heightfield said 0.02)' },

  // ---- WEST FARM PLOTS (LANDMARKS.farmPlots -72,42): field boundaries ---------------
  // The farmW road runs THROUGH the plots ((-58,38) -> (-72,42) -> (-100,36)), so the
  // readable geometry is a NORTH field boundary of stone (z ~33) and a SOUTH field edge of
  // fence (z ~46-48), each >= 3 m beyond the carriageway, and every run stops short of the
  // shipped well (-66,46) / trough (-67.5,48.5) / two haybails (-70,36) and (-63.5,42.5).
  // The wall line keeps the shipped northshire_well in view rather than walling it in.
  { url: 'stone_boundary_wall', x: -64.50, z: 33.00, rotY: 0.280, y: 'ground', minTier: 'low',
    tag: 'field boundary wall, north field edge east third (runs with the farmW bearing) — CLR +0.38 m at every corner of the measured footprint box (limiting road farmW), REL 0.058/0.2 m on live ctx.y, structure lift 0.001 m, water +91.4 m, occupancy +2.35 m (northshire_haybail), sibling gap +0.69 m (stone_boundary_wall), y -0.513' },
  { url: 'stone_boundary_wall', x: -68.95, z: 32.60, rotY: 0.280, y: 'ground', minTier: 'full',
    tag: 'field boundary wall, north field edge middle third — CLR +1.99 m at every corner of the measured footprint box (limiting road farmW), REL 0.045/0.2 m on live ctx.y, structure lift 0 m, water +95.26 m, occupancy +0.73 m (northshire_haybail), sibling gap +0.09 m (stone_boundary_wall), y -0.465' },
  { url: 'stone_boundary_wall', x: -73.05, z: 33.70, rotY: 0.280, y: 'ground', minTier: 'full',
    tag: 'field boundary wall, north field edge west third — CLR +0.76 m at every corner of the measured footprint box (limiting road farmW), REL 0.033/0.2 m on live ctx.y, structure lift 0 m, water +98.04 m, occupancy +0.81 m (northshire_haybail), sibling gap +0.09 m (stone_boundary_wall), y -0.429 — position history: slid 0.15 m west so its end box clears the middle segment; the earlier tag said "butt-jointed at 0.06 m apart", which was a centreline number - box-to-box the two walls actually OVERLAPPED by 0.05 m' },
  { url: 'stone_boundary_wall', x: -77.70, z: 32.80, rotY: 1.850, y: 'ground', minTier: 'full',
    tag: 'field boundary wall closing the plots at their west end (turned 90 deg off the run) — CLR +0 m at every corner of the measured footprint box (limiting road farmW), REL 0.026/0.2 m on live ctx.y, structure lift 0.002 m, water +102.34 m, occupancy +5.02 m (northshire_haybail), sibling gap +1.68 m (stone_boundary_wall), y -0.393' },
  { url: 'field_fence', x: -60.00, z: 45.00, rotY: 0.280, y: 'ground', minTier: 'low',
    tag: 'field fence, south field edge east end — CLR +0.08 m at every corner of the measured footprint box (limiting road farmW), REL 0.034/0.2 m on live ctx.y, structure lift 0.001 m, water +80.96 m, occupancy +1.28 m (northshire_haybail), sibling gap +0.11 m (field_fence), y -0.332' },
  { url: 'field_fence', x: -74.00, z: 48.75, rotY: 0.280, y: 'ground', minTier: 'low',
    tag: 'field fence, south field edge west part — CLR +0.08 m at every corner of the measured footprint box (limiting road farmW), REL 0.013/0.2 m on live ctx.y, structure lift 0 m, water +91.48 m, occupancy +2.43 m (northshire_trough), sibling gap +1.4 m (field_fence), y -0.319' },
  { url: 'field_fence', x: -78.45, z: 47.85, rotY: 0.280, y: 'ground', minTier: 'full',
    tag: 'field fence, south field edge west end — CLR +0.01 m at every corner of the measured footprint box (limiting road farmW), REL 0.042/0.2 m on live ctx.y, structure lift 0.001 m, water +95.9 m, occupancy +6.92 m (northshire_trough), sibling gap +1.4 m (field_fence), y -0.301' },
  { url: 'field_fence', x: -57.60, z: 47.00, rotY: 1.850, y: 'ground', minTier: 'full',
    tag: 'field fence, plot division running off the road edge (turned across the fallow) — CLR +0.88 m at every corner of the measured footprint box (limiting road farmW), REL 0.027/0.2 m on live ctx.y, structure lift 0 m, water +77.78 m, occupancy +3.8 m (northshire_haybail), sibling gap +0.11 m (field_fence), y -0.294 — position history: slid 0.89 m north along its own bearing until its near end cleared the field-edge fence box-to-box; the earlier tag called this a "0.20 m T-joint", also a centreline number, and the true gap was -0.77 m' },

  // ---- VINEYARD ROAD (ROADS.vineyard, (50,44) -> (112,60)) --------------------------
  // Its west end is IN the river channel and the first ~20 m of both shoulders are gorge
  // wall (measured relief 0.8-2.3 m per 4 m), so dressing starts at arc ~19. The whole
  // north (-Z) shoulder is used because Vineyard.ts pushes its 5x34 m trellis block off the
  // SOUTH side (row band measured x 58.2..93.4, z 53.0..69.7) and solveBarnSite() parks the
  // 15x10 m barn at (84,39) - BARN_RECT pads that by 0.25 m to x 76.25..91.75, z 33.75..44.25,
  // and World.ts:172 pushes the pad into WALLS, so it is a SOLID box with no landmark row
  // claiming it. Measured clearances of the three rows below: the wall at 70.19,42.49 is 3.94 m
  // clear of that collider and the two fences 1.76 m / 10.09 m, all >= 6.0 m from the trellis
  // band, and >= 2.7 m from the shipped defias_camp at (90,44) / its re-placed raid camp.
  // The barn centre is not assumed - it is read from the running page's own log line
  // (`[vineyard] rows 5x34 m pitch 2.3 yaw 13.2 deg - barn @84,39`), because that family solves
  // it against the channel and the lane at build time.
  { url: 'stone_boundary_wall', x: 70.19, z: 42.49, rotY: -0.278, y: 'ground', minTier: 'full',
    tag: 'stone boundary wall, vineyard road north shoulder arc 19 — CLR +0.79 m at every corner of the measured footprint box (limiting road vineyard), REL 0.101/0.2 m on live ctx.y, structure lift 0 m, water +12.49 m, occupancy +14.45 m (defias_camp), sibling gap +11.33 m (field_fence), y -0.145' },
  { url: 'field_fence', x: 85.15, z: 46.68, rotY: -0.278, y: 'ground', minTier: 'full',
    tag: 'field fence, vineyard road north shoulder on the barn’s north side, closing the paddock between the barn and the lane — CLR +0.52 m at every corner of the measured footprint box (limiting road vineyard), REL 0.037/0.2 m on live ctx.y, structure lift 0 m, water +27.42 m, occupancy +0.7 m (defias_camp), sibling gap +11.33 m (stone_boundary_wall), y -0.029 — position history: moved twice in one merge cycle. The vineyards family RE-placed its pack (f2856af) and the new garrick_shack/wine_press cluster took this shoulder (-3.46 m); the first replacement site this solver offered (92.4,44.43) was refused because its west end sat inside the vineyard barn collider (BARN_RECT, pushed into WALLS by World.ts:172), and the second (89.15,46.93) was refused at -0.58 m against the shipped defias_camp, because the solver had a weaker FormaProps loader than the audit. Both tools now share one rule implementation, and this site passed it with slack' },
  { url: 'field_fence', x: 104.23, z: 42.85, rotY: -0.278, y: 'ground', minTier: 'full',
    tag: 'field fence, vineyard road north shoulder on the approach to Garrick’s hut (112,60) — CLR +8.59 m at every corner of the measured footprint box (limiting road vineyard), REL 0.067/0.2 m on live ctx.y, structure lift 0.005 m, water +46.46 m, occupancy +0.93 m (harvest_barrels), sibling gap +15.42 m (field_fence), y -0.205 — position history: moved 4.39 m after the vineyards family re-placed its barrels onto the original site (-1.89 m); that is the second time this row has lost its berth to that family, which is exactly why rule 4 re-audits every sibling table on every rebase instead of trusting a one-time check' },

  // ---- WOLF DENS (LANDMARKS.wolfSpot1/-55, wolfSpot2/-42) ---------------------------
  // wolfSpot1 is open meadow: the den goes on the anchor itself, mouth turned EAST to look
  // down the mine road (REL 0.03 m over the whole 3.45 x 2.77 m footprint).
  { url: 'wolf_den_rocks', x: -44.00, z: -55.00, rotY: 1.571, y: 'ground', minTier: 'full',
    tag: 'wolf den on LANDMARKS.wolfSpot1 (-44,-55), mouth facing the mine road — CLR +36.7 m at every corner of the measured footprint box (limiting road mineN), REL 0.033/0.34 m on live ctx.y, structure lift 0 m, water +74.56 m, occupancy +27.86 m (kobold_camp_pack), sibling gap +49.87 m (signpost_single), y -0.282' },
  // wolfSpot2 CANNOT take the row: the anchor (38,-42) is INSIDE the rendered water ribbon
  // (riverDist 1.76 m vs riverHalf 5.05 m; riverbed -4.59 against a water surface of
  // -3.02) and the gorge wall either side is 1.3-1.9 m of relief per 3.4 m, so no den
  // footprint fits closer. The nearest dry AND flat ground is the west bench 16 m due
  // west, which is where this row stands instead: 12.6 m back from the water's edge,
  // looking east over the gorge at the crossing — which is a better den anyway.
  { url: 'wolf_den_rocks', x: 22.00, z: -42.00, rotY: 1.571, y: 'ground', minTier: 'full',
    tag: 'wolf den for LANDMARKS.wolfSpot2 (38,-42) moved 16 m W to the dry bench: the anchor itself is in the channel (riverDist 1.76 < riverHalf 5.05, bed -4.59 under water -3.02) and both gorge walls are 1.3-1.9 m relief per 3.4 m — CLR +14.52 m at every corner of the measured footprint box (limiting road mineN), REL 0.077/0.34 m on live ctx.y, structure lift 0.002 m, water +10.38 m, occupancy +27.74 m (eastvale_log_pile), sibling gap +17.07 m (signpost_single), y -0.387' },
];

const buildPack = makeLandmarkPack('road', PROP_TABLE);

export function buildRoadMarkers(game: Game): THREE.Group | null {
  return buildPack(game);
}
