/**
 * Vineyards — grape-culture + Defias dressing for the SE vineyards and Garrick's
 * vineyard hut (lane world-landmarks-forma, family `vineyards`).
 *
 * ASSETS: public/models/landmarks/vineyards/*.glb.
 * OWNERSHIP: this file belongs to the forma-vineyards L3 worker; shared placement
 * semantics live in ./PropTable.ts and are frozen. The Garrick/NPC models and the
 * existing defias_camp rows in src/world/FormaProps.ts are NOT yours — do not
 * duplicate them, place your new props around them.
 *
 * WHICH WAY AN ASSET LOOKS (rotY arithmetic, stated per asset — the Forma exporter maps
 * a source's (x, y, z) onto GLB (x, z, -y), so a detail authored on forma -Y lands on the
 * GLB's local +Z, and PropTable's rotY maps local +Z onto world (sin rotY, cos rotY) with
 * +Z = south per the layout bible):
 *
 *   grape_arbor      SYMMETRIC tunnel — the bunches hang off BOTH rope cheeks (instanced at
 *                    forma y -0.78/-0.8 and +0.78/+0.8) — so no side is its front and its
 *                    rotY is chosen for the long axis instead: see the row yaw below.
 *   harvest_barrels  stencilled cheek + open crate of pick on forma -Y = local +Z -> direct.
 *   defias_raid_camp the two banner spears on forma -Y = local +Z, fire + crate behind
 *                    them -> direct.
 *   garrick_shack    door + lantern recess authored on forma -Y = local +Z ("front faces
 *                    +Z", as the brief asks) -> direct; rotY = -PI/2 faces the door west.
 *   wine_press       its distinguishing detail — juice barrel, spout and pomace — sits on
 *                    forma +Y = local -Z, so this one row carries atan2(front) + PI.
 *
 * WHAT THOSE rotY VALUES POINT AT (playtests/.../header_audit.ts prints this table): every
 * asymmetric asset's front is aimed at the CLOSEST POINT of the lane polyline (ROADS
 * 'vineyard' in src/data/layout) to that prop, so nothing shows its back to the only walked
 * path — measured residuals: press / barrels#2 / barrels#3 / barrels#4 / raid_camp /
 * barrels#5 exactly 0.0 deg, barrels#1 1.5 deg (it shares a rotY with its siblings so the
 * cluster reads as one worksite). The two exceptions are deliberate: the arbors are
 * symmetric and take the row direction, and garrick_shack's door is fixed WEST by the asset
 * brief — 77.5 deg off the radial to the nearest lane point, but the lane there runs 13 deg
 * off east-west, so a westbound player sees the frontage head-on down the road.
 *
 * THE ARBOR rotY IS THE ROW YAW, NOT A LANE ANGLE. Vineyard.ts lays its 5 trellis rows with
 * the road chord (78,52) -> (112,60), yaw = atan2(8, 34) = 0.2311 rad; its rotateY(yaw) turns
 * a row's long axis onto world (cos yaw, -sin yaw), and PropTable's rotY turns an asset's
 * local +X onto world (cos rotY, -sin rotY) — so rotY = 0.2311 puts an arbor's long axis
 * EXACTLY on the row direction (0.0 deg off, audited). A first pass of this file used
 * 2.8966 = PI - 0.245 believing that was the same thing; it is 27.3 deg off, because
 * atan2(dz, dx) for the chord and rotY = atan2(dx, dz) are complementary parameterisations.
 * Recorded so nobody re-derives it from memory.
 *
 * HEIGHTS AND CLEARANCES — every row says y:'ground', so PropTable places it at ctx.y =
 * groundHeight(x, z) and each asset's datum is its own ground line, which is what makes a
 * floater impossible by construction; what is left to audit is how flat the ground is
 * UNDER the footprint. playtests/round3/world-landmarks-forma/vineyards/placement_probe.ts
 * re-imports the real HeightField/road/row math and measures a 3x3 grid over each rotated
 * footprint using each asset's MEASURED .glb hull (roof overhangs included — a
 * centre-based rectangle hides them and lied to me once). row_frame.ts in the same directory
 * audits the shipped rows against Vineyard.ts's ACTUAL trellis segments and fence polylines,
 * and header_audit.ts re-derives every number in this comment so the prose cannot rot.
 * (Nine rows ship since the shack-swap retired the (96,51) garrick_shack twin; the audit
 * numbers below were measured over the original ten and hold a fortiori for the nine.) Worst case across the rows:
 * sink 0.119 m and bury 0.235 m, both on the loot barrels on the knoll lip; the arbor
 * field sits on 0.07 m of fall and the shack is flat to 0.06 m. Nearest approaches from
 * the same probe (all hull-corner to hull-corner, never centre-to-centre): 1.55 m to a
 * procedural trellis row line (barrels#4, measured past its END posts), 3.08 m to the barn
 * (press), 2.28 m to the metalled road edge (barrels#4), 0.95 m to the rotated bounding box
 * of an existing Defias camp pack (arbor#1 to the lookout pack at (105.5,64.5)), 1.40 m
 * between two of my own props (the loot barrels and the raid camp — deliberately close:
 * spilled pick leaving a raided camp), 0.62 m inside the vineyard's own north fence rail
 * (barrels#4, parked INSIDE the block on purpose — row_frame.ts prints the local a/r that
 * proves it), 4.54 m to Vineyard.ts's procedural camp (raid camp),
 * and 7.03 m to the nearest spawn centre (arbor#1 to the (105,63) lookout spawn, which
 * wanders 6 m — so that mob can brush the arbor's west end; every other row is >= 8.9 m
 * from any spawn centre).
 *
 * THE BARN IS NOT A CONSTANT. src/world/Vineyard.ts solves its site at run time: candidates
 * on a 1 m grid over x 84..112, z 26..48 with footprint-edge riverClear >= 8 m and
 * roadClear >= 4.5 m, excluded if the 15 x 10 m shell (plus a 3 m margin) would overlap the
 * trellis block or stand within 15 m of LANDMARKS.garrickShack, tie-broken by distance to the
 * row block's CENTRE. Replayed, it lands the barn at (84, 39) — footprint x 76.5..91.5
 * z 34..44; BARN_RECT, the collider World.ts walls off, pads that by 0.25 m to
 * 76.25..91.75 / 33.75..44.25, so the barn= numbers below are up to 0.25 m generous against
 * the collider (worst case is the press at 3.08 m, so 2.83 m). (An earlier pass of my probe
 * compared NaN distances in that tie-break and so kept its first candidate at (84, 26);
 * believing it I laid the pressing floor at z 35-45 — which is inside the REAL barn's
 * footprint, z 34..44. Recorded here so nobody re-runs that mistake.) The pressing floor is
 * therefore laid on the barn's east/NE apron, where Vineyard.ts puts nothing of its own: its
 * dressing is press-vat (73.9,40.4), hay at the door (88.2,45.3), barrel stacks (90.4,32.8)
 * and (76.8,33.6), and the closest my four pressing-floor rows come to any of it is 7.61 m
 * (barrels#2's centre, 9.22 m from stack A's anchor, less that anchor's 1.6 m radius; the
 * prop's own hull clears it by more).
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';

/** THE PLACEMENT TABLE (filled by forma-vineyards). See AbbeyYard.ts for row semantics. */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- grape arbors: two pergolas on the east headland OUTSIDE the vineyard fence (their
  // row-block-local a = 23.2 / 26.6 against the fenced ±21), long axis EXACTLY on the
  // trellis-row direction (rotY = the row yaw 0.2311; audited 0.0 deg off), so they read as
  // the five rows carried on past the fence. 2.35 m / 5.69 m off the nearest trellis segment,
  // 4.98 m / 2.55 m off the fence lines, lane edge 6.47 m / 11.08 m, ground fall 0.069 m /
  // 0.042 m across the hull. The nearest neighbour is the existing Defias lookout pack at
  // (105.5,64.5): 0.95 m / 2.52 m off its rotated bounding box — a box-to-box gap, and every
  // mesh of both assets is inside its own box, so nothing of mine can touch theirs. Their
  // own-pack neighbour is 2.95 m away.
  { url: 'grape_arbor', x: 98.6, z: 65.9, rotY: 0.2311, y: 'ground', minTier: 'low',
    tag: 'Vine arbor trained with table grapes, in line with the trellis rows' },
  { url: 'grape_arbor', x: 100.8, z: 71.2, rotY: 0.2311, y: 'ground', minTier: 'low',
    tag: 'Second vine arbor, fruiting over the lane-side headland' },

  // ---- the pressing floor beside the BARN (see the header: barn solved at (84,39)).
  // All four rows sit on the barn's east/NE apron: 3.08-8.14 m off its wall, 15.7-26.2 m off
  // the trellis rows, 8.8-19.5 m off the lane, 2.44-9.79 m off the camp pack at (90,44), and
  // >= 7.6 m from Vineyard.ts's own dressing (header).
  { url: 'wine_press', x: 96.5, z: 42.0, rotY: 2.9229, y: 'ground', minTier: 'low',
    tag: 'Timber wine press and stone trough, worked beside the barn' },
  { url: 'harvest_barrels', x: 100.5, z: 45.5, rotY: -0.2187, y: 'ground', minTier: 'low',
    tag: 'Barrels and vintagero crates at the press' },
  { url: 'harvest_barrels', x: 98.0, z: 38.0, rotY: -0.2187, y: 'ground', minTier: 'full',
    tag: 'Harvest barrels stacked against the barn east side' },
  { url: 'harvest_barrels', x: 100.5, z: 34.5, rotY: -0.2187, y: 'ground', minTier: 'full',
    tag: 'Crate of pick waiting for the press' },

  // ---- a barrow-load of pick left on the row head, INSIDE Vineyard.ts's own fence (its
  // row-block-local coordinates are along-row a = 19.9, across-row r = -0.19 against the
  // fenced a -21..21 / r -0.9..4.9): 1.55 m past row 0's east END post and 0.62 m inside the
  // north rail. It comes in through the open east side of that fence — Vineyard.ts's east
  // polyline only jogs across the outer corner (r 4.9..6.7 at a = 21), so the east end of the
  // block is open to the lane, which is where a vintagero would barrow the pick from. It
  // stands 2.28 m off the metalled edge of the lane — closest this whole pack comes to the road.
  { url: 'harvest_barrels', x: 96.3, z: 61.0, rotY: 2.8966, y: 'ground', minTier: 'full',
    tag: 'Barrels of pick left on the row head' },

  // ---- Defias raid camp on the DRY KNOLL between the vineyard and Garrick's clearing:
  // the flat bench on the far side of the lane (ground -0.149 m, flat to 6 cm across the
  // whole footprint), 3.81 m off the metalled edge, 9.46 m from the nearest existing camp
  // pack, 11.5 m from the nearest spawn centre, 48.8 m above the river line. The barrel
  // row below is the same raid: pick spilled out of a stolen crate on the way up the lane.
  { url: 'defias_raid_camp', x: 104.0, z: 51.5, rotY: -0.245, y: 'ground', minTier: 'low',
    tag: 'Defias raid camp: red banners on spears, campfire and spilled loot' },
  { url: 'harvest_barrels', x: 107.8, z: 48.4, rotY: -0.245, y: 'ground', minTier: 'full',
    tag: 'Vintagero barrels looted out of the vineyard store' },   // knoll lip: sink 0.119 m,
  // 0.235 m of the far hull buried — the worst-ground row here and the only one I would move
  // first if a reviewer dislikes it. It is 7.74 m off the lane and 1.40 m off the raid camp.

  // ---- Garrick's vineyard HUT (structure only: the NPC, campfire, chest and signpost
  // belong to src/world/Vineyard.ts and src/world/FormaProps.ts and are NOT duplicated).
  // Door faces WEST, datum at the door-plane footprint centre, per the asset brief; the lane
  // here runs 13 deg off east-west so a westbound player comes at the frontage head-on.
  // It is NOT on LANDMARKS.garrickShack (112,60), and the probe says it cannot be. That point
  // is the CENTRE of the camp Vineyard.ts already builds (5.6 x 4.8 m plank body, footprint
  // x 108.04..115.96 z 56.27..63.73, straddling the lane on a ~15 % bank that rises east),
  // and Vineyard.ts is read-only for this lane, so a second hut there grows through it: at
  // the anchor this hull buries 1.49 m and its box overlaps that camp (0.00 m); on the apron
  // variant at (107.5,62) it buries 0.80 m and sits 0.00 m off the rotated bounding box of
  // the Defias lookout pack at (105.5,64.5). Scanning every 0.5 m cell of x 88..112, z 42..68
  // for a west-facing hut with bury <= 0.14 m, sink <= 0.08 m, >= 1 m off the procedural
  // camp, >= 1.5 m off either camp pack, >= 2.0 m off my own props and >= 0.6 m off the
  // metalled edge: NOTHING within 17 m of the anchor passes — the bank buries a hut with this
  // door-plane datum by 0.14-1.57 m. 103 cells pass, and they all start on the flat bench
  // 17.2 m west of the anchor, past the raid-camp knoll. This row takes the passing cell with
  // the most room on the lane (2.38 m off the metalled edge, 8.68 m from the procedural camp,
  // 3.60 m / 9.09 m off the two camp packs, flat to 0.059 m); the cells with still more room,
  // best (88,68) at 10.95 m off the lane, stand out in the vineyard field where Vineyard.ts's
  // fence and rows own the ground. Read it as Garrick's pressing hut by the lane with his
  // camped-out shelter up the bank behind it.
  // RETIRED by the shack-swap merge (lane 0f3cc04): the camp retirement + garrick_shack_plinth
  // made the (112,60) anchor carry THE hut (Vineyard.ts, ground+0.44 terrace). This lane-bench
  // twin existed only because the bare anchor buried the door-datum hull 1.49 m; keeping it
  // after the swap shipped two copies of the same mesh 12.04 m apart (both_huts_wide_after.jpg).
  // defias_raid_camp.glb stays a spares asset for a future quest-visible camp decision.
];

const buildPack = makeLandmarkPack('vineyards', PROP_TABLE);

export function buildVineyards(game: Game): THREE.Group | null {
  return buildPack(game);
}
