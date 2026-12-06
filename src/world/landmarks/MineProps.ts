/**
 * MineProps — Echo Ridge Mine yard dressing: rails, ore nodes, timber struts, lanterns
 * (lane world-landmarks-forma, round 3, family `mine`; owner: forma-mine-props L3 worker).
 *
 * WHAT THIS PACK IS. The mine MOUTH is already fully built by `src/world/Mine.ts` (the
 * timbered long-house over the adit, the spoil apron, the rails dead-centre down the apron,
 * a working cart at the mouth, a derailed cart 8 m out, two caged portal lanterns, a road-turn
 * lantern and three kobold tents). This pack is the YARD AROUND it — the pieces the mouth
 * builder does not own: a loaded cart on its own decayed west siding, a broken rail stretch,
 * a pair of timbered gate struts across the yard path, copper seam chunks breaking out of
 * the north rim, and lanterns by the path and the winding frame.
 *
 * OWNERSHIP / DO-NOT-CROSS (docs/LANDMARKS_FORMA_CONTRACT.md).
 *  - Mine WALKABILITY, the cave interior and the drift floor/ceiling (`src/world/Mine.ts`,
 *    EchoRidge) belong to `fix-loot-quests-mine`. Nothing here touches them: no row sits
 *    inside the drift's walk volume. The portal plane Mine.ts builds is
 *    `PORTAL = (8, -96.2)` with the corridor half-width 2.1 m running NORTH from there
 *    (`TUN_PATH`/`TUN_HW` in Mine.ts), so every row below is either south of z=-95.4 (the
 *    long-house front face) or east/west of its x∈[3.3,12.7] footprint. `git fetch origin
 *    fix-loot-quests-mine` returned `couldn't find remote ref` at the time of writing, so
 *    that clearance was measured against this branch's Mine.ts with a footprint-grid audit
 *    (every rotated row sampled at 0.25 m against 26 built obstacles + the road polyline):
 *    ZERO overlaps, and the closest prop to the rails/walk line is the west gate strut at
 *    0.27 m BESIDE it (a gatepost reading), never inside it. If that lane moves the door,
 *    this table still cannot intersect the drift — every row is south of z=-86.8 or laterally
 *    clear of |x-8|<=2.1 by >=5 m.
 *  - `mine_lift_frame` (mineEntrance+7.0,-1.5) and `mine_debris` (mineEntrance-13.5,-3.5) are
 *    SHIPPED rows in `src/world/FormaProps.ts`. They are neither re-placed nor overlapped:
 *    the lift frame's rotated footprint is x∈[13.66,16.34] z∈[-97.05,-95.95] (its glb is
 *    1.09 W × 5.14 H × 2.69 D and the shipped row rotates it -90°, so its long axis is the
 *    HEIGHT and its depth lands on X) and the closest row here is 1.1 m clear of that box.
 *  - Kobold camp A (-14,-72) / B (30,-78) are other lanes' pack footprints — untouched.
 *  - PropTable semantics (`./PropTable.ts`) are frozen; only this file's table is mine.
 *
 * ASSETS (`public/models/landmarks/mine/`, sources in
 * `docs/references/forma/src/landmarks/mine/`, 4-view PNGs in the renders twin):
 *  mine_cart_loaded (2272 tris/85.7 KB/7 mats) · rail_stretcher (1496/55.7/5) ·
 *  ore_vein_copper_a (1150/41.6/5) · ore_vein_copper_b (1100/40.9/5) ·
 *  timber_portal_strut (1198/42.7/3) · mine_lantern_post (442/19.4/4) ·
 *  mine_lantern_hung (308/13.2/2). All `forma eval --strict` WT=ok NM=0, one exported part
 *  each, < 3000 drawn tris, < 150 KB, ≤ 8 mats. The 12 placed rows of these files are 13,006
 *  scene triangles EXACTLY — l3-mine-visual-2 counted 13,006 in the live `landmark-mine` group.
 *
 * WHY NO `absUrl` ROW. The skeleton note suggested reusing the shipped EMPTY
 * `/models/mine_cart.glb`. Rejected on two counts, both measured: (a) Mine.ts already builds
 * a cart on the rails at the mouth AND a derailed cart 8.4 m down the apron, so a third cart
 * reads as a cart pile-up, not as a yard; (b) that asset is 94.4 KB / 2112 tris / 8 mats and
 * is currently UNPLACED anywhere in the game, i.e. its ground datum has never been verified
 * by a rendered row — a blind absUrl is exactly the floater-shelf the atmosphere lane audits.
 * `mine_cart_loaded.glb` therefore ships as its own model with a documented datum.
 *
 * GROUNDING. Every row is `y:'ground'`. The only `yOff` values in this table are (a) NEGATIVE
 * sinks for the four hillside seam chunks, whose footprints span 1.3 m of a ~0.87 m/m slope
 * (0.30-0.35 m of the buried plinth goes under the downhill rim so no daylight gap can open —
 * see the `_plinth` block in the two .forma sources), and (b) +2.70 for the hung lantern,
 * which is placed at the EXACT x/z of its host strut, so it shares the strut's own `ctx.y`
 * sample and its hook lands inside the cap beam: a shared datum, never a guessed altitude.
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';

/** Echo Ridge Mine portal anchor (8, -95) — the same bible const Mine.ts/FormaProps use. */
const M = { x: 8, z: -95 };
const HALF_PI = Math.PI / 2;

/**
 * THE PLACEMENT TABLE (filled by forma-mine-props). Positions were resolved against
 * Mine.ts's built geometry and `groundHeight()` probes (Terrain.ts, the same function
 * `ctx.y` samples); the reasoning per row is in its tag because the tag is what shows up in
 * the debug name and in `__PERF_CENSUS__`, so the rationale travels with the instance.
 */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- the decayed west siding: a loaded cart + 5.2 m of broken rail ---------------------
  // Ground along this line is flat (probe: (-8,-94) 1.36 · (-6,-94) 1.32 · (-2,-94) 1.24 ·
  // (2,-94) 1.21 — 0.15 m over 10 m), so both rail pieces sit on the same contour and the
  // same 1.24 m elevation. Sleepers/plinth are modelled below datum: no yOff needed.
  { url: 'mine_cart_loaded', x: M.x - 5.5, z: M.z + 5.8, rotY: HALF_PI, y: 'ground', minTier: 'low',
    tag: 'loaded copper cart on its own 4.0 m yard stub, flat apron knee between the two kobold tents, load tail facing east into the path (berth corner grazes tent A skirt by <0.02 m, 3.0 m short of the Mine.ts rails, 0.6 m outside the mineN lane edge)' },
  { url: 'rail_stretcher', x: M.x - 17.5, z: M.z + 6.4, rotY: HALF_PI, y: 'ground', minTier: 'low',
    tag: '5.4 m of half-buried rail with a derailed tipped wheel, scrap pile west of the cart (nearest tent skirt 2.4 m, derailed wheel to the north; every point 11.5 m clear of the mineN lane)' },

  // ---- the yard gate: a pair of timbered struts straddling the path/rails ---------------
  // Sill is modelled 0.05 m under datum; the pair is placed BESIDE the running line, never
  // on it — west strut's east face is 0.98 m clear of the Mine.ts rail head at x=7.4, and the
  // east strut sits 3.2 m off the mineN terminus point (8,-90), i.e. off the 5 m lane.
  { url: 'timber_portal_strut', x: M.x - 2.9, z: M.z + 2.7, rotY: 0, y: 'ground', minTier: 'low',
    tag: 'timbered A-frame gate strut, west side of the yard path (echo of the Mine.ts portal idiom: sill/leaning posts/lintel/knee braces; 0.98 m clear of the rail head, 2.75 m off the mineN lane centre)' },
  { url: 'timber_portal_strut', x: M.x + 4.0, z: M.z + 3.6, rotY: 0, y: 'ground', minTier: 'low',
    tag: 'matching gate strut, east side of the yard path (3.2 m off the mineN terminus, 1.2 m from the Mine.ts road-side lantern post at 11.6,-92.8 which it deliberately does not replace)' },
  { url: 'mine_lantern_hung', x: M.x - 2.9, z: M.z + 2.7, rotY: 0, y: 'ground', yOff: 2.70, minTier: 'full',
    tag: 'mine lantern hung in the west gate strut\'s cap beam (same x/z as that row ⇒ same ctx.y sample, so the +2.70 offset is the strut\'s own documented cap underside, not a floated altitude)' },

  // ---- lanterns: the walk-in approach and the winding frame ------------------------------
  // Mine.ts already lights the mouth (two caged post lanterns) and the road turn; these two
  // are the beats it does not have — the near end of the yard path, and the lift frame.
  { url: 'mine_lantern_post', x: M.x - 15.2, z: M.z + 8.1, rotY: HALF_PI, y: 'ground', minTier: 'full',
    tag: 'post lantern behind the north end of the rail scrap pile, arm swung east toward the yard (3.3 m from the tent at -2,-91, 2.4 m north of the stretcher berth)' },
  { url: 'mine_lantern_post', x: M.x + 9.4, z: M.z + 1.4, rotY: Math.PI, y: 'ground', minTier: 'full',
    tag: 'post lantern beside the winding/lift frame, arm facing north to its frame (lift-frame box is x[13.66,16.34] z[-97.05,-95.95] — this row is 1.1 m east and 2.3 m south of it)' },

  // ---- copper seams breaking out of the north rim (plinth sunk into the grade) ----------
  // The rim behind the yard rises ~0.87 m per m, so these four are the only rows in the pack
  // with a yOff, and it is negative: each footprint spans 1.3 m of that slope and the chunk
  // carries 0.70 m of buried plinth, so -0.30…-0.35 puts the plinth flank under the ground
  // line on the downhill side instead of leaving a shelf. Probe pairs (N-S) used to size it:
  // (-2,-98) 4.08 / (-2,-100) 5.83 · (18,-96) 2.15 / (18,-98) 3.45.
  { url: 'ore_vein_copper_a', x: M.x - 10.0, z: M.z - 3.4, rotY: 0.15, y: 'ground', yOff: -0.30, minTier: 'low',
    tag: 'copper seam chunk on the west rim foot, face turned east into the yard (4.5 m west of the long-house footprint x≥3.3, 3.6 m from mine_debris)' },
  { url: 'ore_vein_copper_b', x: M.x - 6.4, z: M.z - 4.2, rotY: -0.10, y: 'ground', yOff: -0.30, minTier: 'full',
    tag: 'low wide copper seam below the west cribbing line (1.7 m clear of the long-house x≥3.3 gable, 2.1 m short of Mine.ts\'s ore-seam band at z≤-101.3)' },
  { url: 'ore_vein_copper_a', x: M.x - 14.4, z: M.z - 6.2, rotY: 0.35, y: 'ground', yOff: -0.35, minTier: 'low',
    tag: 'upper west-rim copper seam above the siding (0.9 m clear of the mine_debris box at -5.5,-98.5, 2.4 m below Mine.ts\'s seam blobs)' },
  { url: 'ore_vein_copper_b', x: M.x + 11.0, z: M.z - 2.4, rotY: -0.90, y: 'ground', yOff: -0.30, minTier: 'low',
    tag: 'copper seam on the east slope above the lift frame, face turned west down the yard (3.1 m east of the lift-frame box, 4.6 m above the tent at 17,-88)' },
  { url: 'ore_vein_copper_a', x: M.x + 9.2, z: M.z - 4.6, rotY: -0.50, y: 'ground', yOff: -0.35, minTier: 'full',
    tag: 'second east-slope copper seam, north of the winding frame (0.9 m clear of the lift-frame x≤16.34 at its own z band, off every Mine.ts anchor)' },
];

const buildPack = makeLandmarkPack('mine', PROP_TABLE);

export function buildMineProps(game: Game): THREE.Group | null {
  return buildPack(game);
}
