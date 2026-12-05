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
 *   1. ROAD CLEARANCE — distance to EVERY `ROADS` polyline >= width/2 + 3 m, sampled at
 *      five stations across the footprint AND at both of its edges (a 4 m wall/fence is a
 *      4.16 m body, so its ends are checked, not just its centre). Roads are 5-7 m wide
 *      (the abbey plaza 16 m), so this is ">= 3 m BEYOND the carriageway", never on it.
 *   2. DRY — outside the rendered water ribbon: riverDist >= riverHalf(z) + 1.2 m.
 *   3. RELIEF — max-min of `groundHeight` across the footprint <= 0.14 m (signposts),
 *      <= 0.20 m (walls/fences), <= 0.34 m (dens). This is the rule that matters because
 *      `y:'ground'` samples ctx.y at the row's CENTRE only: relief along a 4 m run is
 *      exactly what would make a wall float. Measured relief per row is in its tag.
 *   4. NO CLASH — >= prop radius + 0.7 m clear of every row that already stands
 *      (all 20 outdoor `FormaProps.ts` rows, the two procedural footbridges in
 *      River.ts `BRIDGES`, ABBEY.gate/plaza/graveyard, the vendor wagon row, the spawn
 *      point), off the Abbey terrace rectangle, >= 2 m from every Vineyard trellis row
 *      segment and >= 3 m from the Vineyard barn AABB (both re-derived from Vineyard.ts).
 *
 * Every row also carries its measured ctx.y-equivalent (`groundHeight` at that exact
 * point) so the grounding audit can diff it against the live `ctx.y` sample.
 *
 * ── THE TIMBER FOOTBRIDGE IS DELIBERATELY NOT PLACED (measured SKIP) ─────────────────
 * The contract allows reusing the shipped `timber_footbridge.glb` as an `absUrl` row at a
 * real crossing, datum = DECK CROWN, span tracking local -Z. The only crossing near the
 * vineyard road is where that road's own spline starts IN the channel: (50,44) is a
 * vertex of BOTH `ROADS.vineyard` and `RIVER_PATH`. Measured at that station:
 *
 *   water ribbon surface (River.ts waterY + 0.1)      -3.66        (channel half 5.7 m)
 *   bank ground at +-4.5 m perpendicular              -4.58 / -4.50
 *   riverbed at the centreline                        -4.54
 *   => bank minus water                               -0.9  (a crossing needs >= -0.15)
 *
 * The model's grammar (docs/references/forma/src/timber_footbridge.forma: 7.5 m span
 * between springings, deck ends 1.15 m below the crown, abutment feet 1.88 m below it,
 * structure reaching +-5.03 m) therefore cannot work anywhere in that reach: to clear the
 * water by 0.2 m over its own wet reach the crown must sit at -2.31, which puts the DECK
 * ENDS 0.9 m above dry ground and leaves the abutment feet 0.2-0.7 m off it — a floater on
 * both banks, with its ends standing in open water because the channel (11.4 m of water)
 * is wider than the bridge. A full-river scan over every station z in [-140, 160] found
 * the best bank-minus-water margin anywhere is +0.06 m at (26.6, 82.4) — 11 m from the
 * ALREADY SHIPPED procedural footbridge at (16, 86), i.e. a duplicate, not a crossing.
 * Both shipped crossings hide this by being 12 m spans with 2 m of rise whose abutments
 * sink into the mud flat (deck crown +0.71 / +0.32, ground at +-3.75 m -4.56 / -4.18),
 * which is a different grammar from this 7.5 m model. So the row below stays commented out
 * rather than shipping a floating bridge, per the spec's own instruction.
 *
 *   // { absUrl: '/models/timber_footbridge.glb', x: 49.9, z: 44.5, rotY: ...,
 *   //   y: 'ground', yOff: 2.25, tier 'full', tag: 'SKIPPED: deck would stand 0.9 m
 *   //   over dry ground, see the measured SKIP block above' },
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
  { url: 'signpost_4way', x: 7.50, z: 34.00, rotY: 3.142, y: 'ground', minTier: 'low',
    tag: 'crossroads fingerpost, east shoulder of ABBEY.gate (0,28) — mainS centre 7.5 m (carriageway edge +4.0), abbeyPlaza band clear +0.04, 5.4 m clear of the gate post, REL 0.05 m, y 0.18' },
  // farmW fork (-30,30): primary arm WNW down the farm road toward farmPlots (-72,42),
  // second arm 90 deg off it (SSE) reads as the plot frontage.
  { url: 'signpost_single', x: -31.50, z: 24.25, rotY: -1.090, y: 'ground', minTier: 'low',
    tag: 'waymarker at the farmW fork (-30,30), north shoulder — farmW centre 5.9 m (edge +3.4), REL 0.03 m, y -0.21' },
  // mineN spur (2,-58): primary arm due N to the Echo Ridge portal (8,-95), second arm W
  // into the wolf country (wolfSpot1 -44,-55).
  { url: 'signpost_single', x: 8.00, z: -57.50, rotY: 3.142, y: 'ground', minTier: 'low',
    tag: 'waymarker at the mineN spur (2,-58), east shoulder — mineN centre 6.0 m (edge +3.5), REL 0.00 m, y -0.36' },
  // east road fork (22,4): primary arm WSW back to the Abbey gate, second arm ESE down
  // the east road to the river crossing (riverBridgeE 40,-6) and the Eastvale blockade.
  { url: 'signpost_single', x: 21.75, z: -3.25, rotY: -0.870, y: 'ground', minTier: 'low',
    tag: 'waymarker at the east road fork (22,4), north shoulder — east centre 6.5 m (edge +3.5), REL 0.01 m, y 0.18' },

  // ---- WEST FARM PLOTS (LANDMARKS.farmPlots -72,42): field boundaries ---------------
  // The farmW road runs THROUGH the plots ((-58,38) -> (-72,42) -> (-100,36)), so the
  // readable geometry is a NORTH field boundary of stone (z ~33) and a SOUTH field edge of
  // fence (z ~46-48), each >= 3 m beyond the carriageway, and every run stops short of the
  // shipped well (-66,46) / trough (-67.5,48.5) / two haybails (-70,36) and (-63.5,42.5).
  // The wall line keeps the shipped northshire_well in view rather than walling it in.
  { url: 'stone_boundary_wall', x: -64.50, z: 33.00, rotY: 0.280, y: 'ground', minTier: 'low',
    tag: 'field boundary wall, north field edge east third (runs with the farmW bearing) — CLR +0.54 beyond the edge, REL 0.06 m, y -0.51, 2.2 m clear of the haybail at (-70,36)' },
  { url: 'stone_boundary_wall', x: -68.95, z: 32.60, rotY: 0.280, y: 'ground', minTier: 'full',
    tag: 'field boundary wall, north field edge middle third — CLR +2.15, REL 0.05 m, y -0.47' },
  { url: 'stone_boundary_wall', x: -72.90, z: 33.70, rotY: 0.280, y: 'ground', minTier: 'full',
    tag: 'field boundary wall, north field edge west third — CLR +0.96, REL 0.03 m, y -0.43' },
  { url: 'stone_boundary_wall', x: -77.75, z: 33.00, rotY: 1.850, y: 'ground', minTier: 'full',
    tag: 'field boundary wall closing the plots at their west end (turned 90 deg off the run) — CLR +0.00 (exactly at the +3 m rule), REL 0.03 m, y -0.39' },
  { url: 'field_fence', x: -60.00, z: 45.00, rotY: 0.280, y: 'ground', minTier: 'low',
    tag: 'field fence, south field edge east end — CLR +0.13, REL 0.04 m, y -0.33, 2.4 m clear of haybail (-63.5,42.5)' },
  { url: 'field_fence', x: -74.00, z: 48.75, rotY: 0.280, y: 'ground', minTier: 'low',
    tag: 'field fence, south field edge west part — CLR +0.14, REL 0.02 m, y -0.32, 2.7 m clear of the trough (-67.5,48.5)' },
  { url: 'field_fence', x: -78.45, z: 47.80, rotY: 0.280, y: 'ground', minTier: 'full',
    tag: 'field fence, south field edge west end — CLR +0.04, REL 0.04 m, y -0.30' },
  { url: 'field_fence', x: -58.00, z: 46.00, rotY: 1.850, y: 'ground', minTier: 'full',
    tag: 'field fence, plot division running off the road edge (turned across the fallow) — CLR +0.07, REL 0.05 m, y -0.30' },

  // ---- VINEYARD ROAD (ROADS.vineyard, (50,44) -> (112,60)) --------------------------
  // Its west end is IN the river channel and the first ~20 m of both shoulders are gorge
  // wall (measured relief 0.8-2.3 m per 4 m), so dressing starts at arc ~19. The whole
  // north (-Z) shoulder is used because Vineyard.ts pushes its 5x34 m trellis block 9.6 m
  // off the SOUTH side (row band measured x 58.2..93.4, z 53.0..69.7) and solveBarnSite()
  // parks the 15x10 m barn at (84,39) => rect x 76.5..91.5 z 34..44; every row below is
  // >= 11 m from a trellis row and >= 3.2 m from that barn rect, and >= 5.5 m from the
  // shipped defias_camp at (90,44).
  { url: 'stone_boundary_wall', x: 70.19, z: 42.49, rotY: -0.278, y: 'ground', minTier: 'full',
    tag: 'stone boundary wall, vineyard road north shoulder arc 19 — CLR +0.95, REL 0.10 m, y -0.14, trellis 11.8 m / barn 4.2 m / Defias camp 19.9 m clear, 12.5 m above the water line' },
  { url: 'field_fence', x: 96.40, z: 48.93, rotY: -0.278, y: 'ground', minTier: 'full',
    tag: 'field fence, vineyard road north shoulder east of the barn — CLR +0.84, REL 0.04 m, y -0.06, trellis 11.7 m / barn 4.9 m clear' },
  { url: 'field_fence', x: 102.23, z: 50.35, rotY: -0.278, y: 'ground', minTier: 'full',
    tag: 'field fence, vineyard road north shoulder toward Garrick’s hut (112,60) — CLR +0.88, REL 0.05 m, y -0.13, barn 10.3 m / hut 13.7 m clear' },

  // ---- WOLF DENS (LANDMARKS.wolfSpot1/-55, wolfSpot2/-42) ---------------------------
  // wolfSpot1 is open meadow: the den goes on the anchor itself, mouth turned EAST to look
  // down the mine road (REL 0.03 m over the whole 3.45 x 2.77 m footprint).
  { url: 'wolf_den_rocks', x: -44.00, z: -55.00, rotY: 1.571, y: 'ground', minTier: 'full',
    tag: 'wolf den on LANDMARKS.wolfSpot1 (-44,-55), mouth facing the mine road — REL 0.03 m, y -0.28, 44.7 m off the mineN carriageway, 81.8 m from the river' },
  // wolfSpot2 CANNOT take the row: the anchor (38,-42) is INSIDE the rendered water ribbon
  // (riverDist 1.76 m vs riverHalf 5.05 m; riverbed -4.59 against a water surface of
  // -3.02) and the gorge wall either side is 1.3-1.9 m of relief per 3.4 m, so no den
  // footprint fits closer. The nearest dry AND flat ground is the west bench 16 m due
  // west, which is where this row stands instead: 12.6 m back from the water's edge,
  // looking east over the gorge at the crossing — which is a better den anyway.
  { url: 'wolf_den_rocks', x: 22.00, z: -42.00, rotY: 1.571, y: 'ground', minTier: 'full',
    tag: 'wolf den for LANDMARKS.wolfSpot2 (38,-42) moved 16 m W to the dry bench: the anchor itself is in the channel (riverDist 1.76 < riverHalf 5.05, bed -4.59 under water -3.02) and both gorge walls are 1.3-1.9 m relief per 3.4 m — REL 0.03 m, y -0.39, 17.7 m from the channel centreline, 17 m off the east road' },
];

const buildPack = makeLandmarkPack('road', PROP_TABLE);

export function buildRoadMarkers(game: Game): THREE.Group | null {
  return buildPack(game);
}
