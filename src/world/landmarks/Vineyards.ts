/**
 * Vineyards — grape-culture + Defias dressing for the SE vineyards and Garrick's
 * shack (lane world-landmarks-forma, family `vineyards`).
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
 * Every rotY below is the direction a player on the vineyard lane sees that front from,
 * computed as the closest point of the lane polyline (ROADS 'vineyard' in src/data/layout)
 * to each prop, so no asset shows its back to the only walked path. The arbor value,
 * 2.8966 = PI - 0.245, additionally keeps their long axis exactly on the trellis-row
 * chord: Vineyard.ts lays its 5 rows with the road chord (78,52) -> (112,60), yaw
 * atan2(8, 34) = 0.2311 rad, and a PI flip preserves that axis.
 *
 * HEIGHTS / ZERO FLOATERS: every row says y:'ground', so PropTable places it at ctx.y =
 * groundHeight(x, z) and each asset's datum is its own ground line — no floaters by
 * construction. A node probe against the real HeightField, the road spline and a copy of
 * the barn-site solver Vineyard.ts runs measured a 3x3 ground grid over each ROTATED
 * footprint: largest sink 17 cm (garrick_shack — its door apron is the lip of the bank),
 * largest bury 39 cm (the shack's uphill rear wall, which reads as terraced into the
 * slope); every other row sinks <= 9 cm and buries <= 15 cm. Closest approaches from the
 * same probe: 2.5 m to a procedural trellis row line, 2.7 m to the solved barn footprint,
 * 0.5 m to the metalled road edge, 3.2 m to the existing Forma camp packs.
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';

/** THE PLACEMENT TABLE (filled by forma-vineyards). See AbbeyYard.ts for row semantics. */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- grape arbors: they EXTEND the field across the headland east/south-east of the
  // trellis rows' ends, running parallel to them. Nearest row line 7.3 m / 9.6 m, metalled
  // lane edge 6.4 m / 11.1 m, and 6.1 m / 8.2 m from the existing Defias camp pack at
  // (105.5, 64.5) in src/world/FormaProps.ts (its rows are not duplicated here).
  { url: 'grape_arbor', x: 99.6, z: 66.1, rotY: 2.8966, y: 'ground', minTier: 'low',
    tag: 'Vine arbor trained with table grapes, east of the trellis rows' },
  { url: 'grape_arbor', x: 100.8, z: 71.2, rotY: 2.8966, y: 'ground', minTier: 'low',
    tag: 'Second vine arbor, fruiting over the lane-side headland' },

  // ---- pressing gear beside the BARN. Vineyard.ts solves the barn site at runtime (the
  // candidate nearest the rows with riverClear >= 8 m and roadClear >= 4.5 m); the probe's
  // copy of that solver lands it at (84, 26), footprint x 76.25..91.75 z 20.75..31.25 —
  // clearances below are to that rect. Vineyard.ts puts its OWN dressing on the far side of
  // the barn (press/vat 73.9,27.4 · stack A 90.4,19.8 · stack B 76.8,20.6 · hay at the door
  // 88.2,32.3), so this cluster takes the lane-facing SE/E side: 2.7-6.4 m off the barn
  // wall, 22-27 m off the rows, 7.3-11.8 m off the camp pack at (90, 44).
  { url: 'wine_press', x: 90.5, z: 35.2, rotY: 2.9229, y: 'ground', minTier: 'low',
    tag: 'Timber wine press and stone trough, worked beside the barn' },
  { url: 'harvest_barrels', x: 88.6, z: 35.4, rotY: -0.2187, y: 'ground', minTier: 'low',
    tag: 'Barrels and vintagero crates at the press' },
  { url: 'harvest_barrels', x: 94.4, z: 33.0, rotY: -0.2187, y: 'ground', minTier: 'full',
    tag: 'Harvest barrels stacked against the barn east side' },
  { url: 'harvest_barrels', x: 93.6, z: 37.6, rotY: -0.2187, y: 'ground', minTier: 'full',
    tag: 'Crate of pick waiting for the press' },

  // ---- a barrow-load of pick left on the field's own headland, inside the open east end
  // of the vineyard fence: 2.5 m off the nearest trellis row line, 4.3 m from the nearer
  // fence line, 5.5 m from the lane, 9.3 m from the nearest mob spawn centre.
  { url: 'harvest_barrels', x: 95.8, z: 61.6, rotY: 2.8966, y: 'ground', minTier: 'full',
    tag: 'Barrels of pick left on the row head' },

  // ---- Defias raid camp on the DRY KNOLL between the vineyard and Garrick's clearing: the
  // bench on the far side of the lane (ground -0.149 m, flat to 4 cm across the whole
  // footprint, so it needs no sink at all), 6.3 m from the lane, 3.8 m off the metalled
  // edge, 15.9 m from the pack at (90, 44), 13.1 m from the pack at (105.5, 64.5), 11.5 m
  // from the nearest spawn centre and 48.8 m above the river line — pick spilled out of a
  // stolen crate on the way up the lane (the barrel below is the same loot).
  { url: 'defias_raid_camp', x: 104.0, z: 51.5, rotY: -0.245, y: 'ground', minTier: 'low',
    tag: 'Defias raid camp: red banners on spears, campfire and spilled loot' },
  { url: 'harvest_barrels', x: 107.0, z: 49.8, rotY: -0.245, y: 'ground', minTier: 'full',
    tag: 'Vintagero barrels looted out of the vineyard store' },

  // ---- Garrick's vineyard shack (structure only: the NPC, campfire, chest and signpost
  // belong to src/world/Vineyard.ts and src/world/FormaProps.ts and are NOT duplicated).
  // Door faces WEST along the lane, datum at the door-plane footprint centre, per the asset
  // brief. LANDMARKS.garrickShack (112, 60) is the CENTRE of the existing procedural camp —
  // its plank body is 5.6 x 4.8 m (footprint x 108.04..115.96 z 56.27..63.73) standing on a
  // 15 % bank that rises east — and Vineyard.ts is read-only for this lane, so a second
  // structure cannot stand on that centre without growing through it. This row therefore
  // takes the flat lane-side apron immediately west-north-west of it: 0.5 m clear of the
  // procedural footprint, 0.5 m off the metalled edge, 3.2 m from the camp pack, 2.7 m from
  // the garrick/defias spawn centre (that pack patrols a 6 m radius, so nothing can be both
  // near the anchor and outside it) — it reads as Garrick's pressing shed in front of his
  // hut. Flat datum: sink 17 cm at the door lip, uphill rear wall 39 cm into the bank.
  { url: 'garrick_shack', x: 107.5, z: 62.0, rotY: -Math.PI / 2, y: 'ground', minTier: 'low',
    tag: "Garrick Padfoot's vineyard shack, door open to the lane" },
];

const buildPack = makeLandmarkPack('vineyards', PROP_TABLE);

export function buildVineyards(game: Game): THREE.Group | null {
  return buildPack(game);
}
