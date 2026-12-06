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
 *   grape_arbor      symmetric tunnel, LENGTH along local X, fruit + leaf fringe on the
 *                    forma -Y cheek = local +Z  -> rotY = atan2(frontX, frontZ) directly.
 *   harvest_barrels  stencilled cheek + open crate of pick on forma -Y = local +Z -> direct.
 *   defias_raid_camp the two banner spears on forma -Y = local +Z, fire + crate behind
 *                    them -> direct.
 *   garrick_shack    door + lantern recess authored on forma -Y = local +Z ("front faces
 *                    +Z", as the brief asks) -> direct; rotY = -PI/2 faces the door west.
 *   wine_press       its distinguishing detail — juice barrel, spout and pomace — sits on
 *                    forma +Y = local -Z, so this one row carries atan2(front) + PI.
 *
 * Every rotY is the direction a player on the vineyard lane sees that front from, computed
 * as the closest point of the lane polyline (ROADS 'vineyard' in src/data/layout) to each
 * prop, so no asset shows its back to the only walked path. The arbor value, 2.8966 =
 * PI - 0.245, additionally keeps their long axis on the trellis-row chord: Vineyard.ts
 * lays its 5 rows with the road chord (78,52) -> (112,60), yaw atan2(8, 34) = 0.2311 rad,
 * and a PI flip preserves that axis.
 *
 * HEIGHTS AND CLEARANCES — every row says y:'ground', so PropTable places it at ctx.y =
 * groundHeight(x, z) and each asset's datum is its own ground line, which is what makes a
 * floater impossible by construction; what is left to audit is how flat the ground is
 * UNDER the footprint. playtests/round3/world-landmarks-forma/vineyards/placement_probe.ts
 * re-imports the real HeightField/road/row math and measures a 3x3 grid over each rotated
 * footprint using each asset's MEASURED .glb hull (roof overhangs included — a
 * centre-based rectangle hides them and lied to me once). Worst case across the ten rows:
 * sink 0.119 m and bury 0.235 m, both on the loot barrels on the knoll lip; the arbor
 * field sits on 0.07 m of fall and the shack is flat to 0.06 m. Nearest approaches from
 * the same probe (all hull-corner to hull-corner, never centre-to-centre): 1.55 m to a
 * procedural trellis row line (past its END posts), 3.08 m to the barn, 2.28 m to the
 * metalled road edge, 0.95 m to the rotated bounding box of the existing Defias camp pack,
 * 1.40 m between two of my own props (the loot barrels and the raid camp — deliberately
 * close: spilled pick leaving a raided camp).
 *
 * THE BARN IS NOT A CONSTANT. src/world/Vineyard.ts solves its site at run time (the
 * candidate nearest the row block with riverClear >= 8 m and roadClear >= 4.5 m). The
 * probe replays that solver and it lands the barn at (84, 39) — footprint x 76.5..91.5
 * z 34..44. (An earlier pass of mine read (84, 26) because the tie-break compared NaN
 * distances and so kept the first candidate; the press cluster that pass produced was
 * standing INSIDE the barn. Recorded here so nobody re-runs that mistake.) The pressing
 * floor below is therefore laid on the barn's east/NE apron, where Vineyard.ts puts
 * nothing of its own: its dressing is press-vat (73.9,40.4), hay at the door (88.2,45.3),
 * barrel stacks (90.4,32.8) and (76.8,33.6).
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';

/** THE PLACEMENT TABLE (filled by forma-vineyards). See AbbeyYard.ts for row semantics. */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- grape arbors: two pergolas laid end to end along the field's east headland,
  // parallel to the trellis rows they extend (long axis on the row chord). Nearest row
  // LINE 2.55 m / 5.89 m (measured to the end posts), lane edge 6.5 m / 11.1 m, and clear
  // of the existing Defias lookout pack at (105.5, 64.5) — 0.95 m to its rotated bbox and
  // 4.4 m to the second one.
  { url: 'grape_arbor', x: 98.6, z: 65.9, rotY: 2.8966, y: 'ground', minTier: 'low',
    tag: 'Vine arbor trained with table grapes, east of the trellis rows' },
  { url: 'grape_arbor', x: 100.8, z: 71.2, rotY: 2.8966, y: 'ground', minTier: 'low',
    tag: 'Second vine arbor, fruiting over the lane-side headland' },

  // ---- the pressing floor beside the BARN (see the header: barn solved at (84,39)).
  // All four rows sit on the barn's east/NE apron: 3.08-8.14 m off its wall, 15-26 m off
  // the trellis rows, 8.8-19.5 m off the lane, 2.4-9.8 m off the Defias camp at (90, 44),
  // and 4.8 m+ from Vineyard.ts's own barrel stacks.
  { url: 'wine_press', x: 96.5, z: 42.0, rotY: 2.9229, y: 'ground', minTier: 'low',
    tag: 'Timber wine press and stone trough, worked beside the barn' },
  { url: 'harvest_barrels', x: 100.5, z: 45.5, rotY: -0.2187, y: 'ground', minTier: 'low',
    tag: 'Barrels and vintagero crates at the press' },
  { url: 'harvest_barrels', x: 98.0, z: 38.0, rotY: -0.2187, y: 'ground', minTier: 'full',
    tag: 'Harvest barrels stacked against the barn east side' },
  { url: 'harvest_barrels', x: 100.5, z: 34.5, rotY: -0.2187, y: 'ground', minTier: 'full',
    tag: 'Crate of pick waiting for the press' },

  // ---- a barrow-load of pick left on the field's own headland, inside the open east end
  // of the vineyard fence: 1.55 m past the nearest row's end posts, 2.28 m off the lane.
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
    tag: 'Vintagero barrels looted out of the vineyard store' },

  // ---- Garrick's vineyard HUT (structure only: the NPC, campfire, chest and signpost
  // belong to src/world/Vineyard.ts and src/world/FormaProps.ts and are NOT duplicated).
  // Door faces WEST across the lane, datum at the door-plane footprint centre, per the
  // asset brief. It is NOT on LANDMARKS.garrickShack (112,60), and it cannot be: that
  // point is the CENTRE of the camp Vineyard.ts already builds (5.6 x 4.8 m plank body,
  // footprint x 108.04..115.96 z 56.27..63.73, straddling the lane, on a ~15 % bank that
  // rises east) and Vineyard.ts is read-only for this lane, so a second hut on the anchor
  // grows through it; worse, this asset's hull is 4.62 m deep with the datum at the door,
  // so a west-facing placement up that bank buries its rear wall 0.80 m in the ground and
  // leaves 0.00 m clearance to the Defias lookout pack at (105.5,64.5) — both measured, see
  // the probe. An exhaustive scan of x 96..112, z 42..68 for a west-facing placement with
  // bury <= 0.14 m, >= 1 m from the procedural camp, >= 1.5 m from the existing packs and
  // >= 0.6 m off the metalled edge returned TWO admissible spots, both on the flat bench
  // west of the knoll. This row takes the better one: flat to 0.06 m, 8.68 m from the
  // procedural camp, 3.60 m from the lookout pack, 2.38 m off the lane. It reads as
  // Garrick's pressing hut by the lane, with his camped-out shelter up the bank behind it.
  // DECISION FOR THE LANE OWNER: retire the procedural camp in Vineyard.ts (then this hut
  // wants the anchor and a terraced foundation) or accept the two-structure reading.
  { url: 'garrick_shack', x: 96.0, z: 51.0, rotY: -Math.PI / 2, y: 'ground', minTier: 'low',
    tag: "Garrick Padfoot's vineyard hut, door open to the lane" },
];

const buildPack = makeLandmarkPack('vineyards', PROP_TABLE);

export function buildVineyards(game: Game): THREE.Group | null {
  return buildPack(game);
}
