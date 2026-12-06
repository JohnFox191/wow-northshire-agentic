/**
 * AbbeyYard — Stormwind courtyard dressing for the Abbey yard/plaza + the attackable
 * training-dummy hook (lane world-landmarks-forma, family `abbey-yard`).
 *
 * ASSETS: public/models/landmarks/abbey-yard/*.glb (the url column is the bare file
 *   name; PropTable composes /models/landmarks/abbey-yard/<url>.glb).
 * OWNERSHIP: this file and ./TrainingDummy.ts belong to the forma-abbey-yard L3 worker.
 *   Shared placement semantics (tier gate, grounding, perf tags) live in ./PropTable.ts
 *   and are FROZEN. Extra runtime behaviour (the training-dummy combat hook) is in
 *   ./TrainingDummy.ts and is wired from buildAbbeyYard().
 *
 * GROUNDING: every row is `y:'ground'`. `ctx.y` routes through `abbeyFloor`
 * (World.heightAt → Ctx.surface = abbeyFloor), which returns the terrace top (1.45)
 * across the whole walled precinct (|x|<=21, -20<=z<=26.85). Every coordinate below is
 * on that terrace and OUTSIDE the solid nave/transept footprints, so a row lands exactly
 * on the built surface — never a floater (the world-atmosphere lane audits floaters).
 *
 * PATH/SIGHTLINE DISCIPLINE (spec §2): nothing sits in the south portal lane (the door
 * corridor runs |x|<2 from the facade z18 down to the gate z28), nothing blocks the
 * gate sightline from the spawn road (that sightline runs x~0, z 18..52), and no row
 * duplicates a coordinate in src/world/FormaProps.ts. Props sit BESIDE the plaza paths
 * and around the hall-of-arms yard, framing the hero view without occluding it.
 *
 * TIER POLICY (spec §2): exactly 2 hero rows are 'minimal' — the Stormwind lion banner
 * pair that frames the portal. Lanterns/racks/forge are dressing on 'low'/'full'.
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';
import { spawnTrainingDummies } from './TrainingDummy';

/**
 * THE PLACEMENT TABLE (filled by forma-abbey-yard).
 * Datum on every row: footprint centre at ground, front faces +Z (south) at rotY 0.
 * Every row `y:'ground'` (ctx.y honours the abbey terrace built surface = 1.45).
 */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- Stormwind lion banner pair: frames the portal lane, off the gate sightline (x=0).
  //      The only 'minimal' rows (hero Stormwind identity on the plaza). ----
  { url: 'lion_banner', x: -6.5, z: 20.5, rotY: 0,       y: 'ground', minTier: 'minimal', tag: 'Stormwind lion banner framing the plaza, west of the portal lane' },
  { url: 'lion_banner', x:  6.5, z: 20.5, rotY: 0,       y: 'ground', minTier: 'minimal', tag: 'Stormwind lion banner framing the plaza, east of the portal lane' },
  // ---- Wrought-iron post lanterns: courtyard dressing, warm emissive glass. Deliberately
  //      NOT on the abbey's own lamp-post spots (+-8.5, 22/30) and off the x=0 sightline. ----
  { url: 'courtyard_lantern', x: -11,   z: 7.5,  rotY: 0,       y: 'ground', minTier: 'low',  tag: 'wrought-iron post lantern, west yard' },
  { url: 'courtyard_lantern', x:  10.5, z: 12,   rotY: 0,       y: 'ground', minTier: 'low',  tag: 'wrought-iron post lantern, east yard' },
  { url: 'courtyard_lantern', x: -10.5, z: 15,   rotY: 3.1416,  y: 'ground', minTier: 'full', tag: 'courtyard lantern, west yard inner row' },
  { url: 'courtyard_lantern', x:  18,   z: 10,   rotY: 3.1416,  y: 'ground', minTier: 'full', tag: 'courtyard lantern, east yard by the hall-of-arms' },
  // ---- Hall-of-arms yard dressing (east courtyard, south of the E transept / Llane's porch). ----
  { url: 'weapon_rack', x:  10, z: 3, rotY:  1.5708, y: 'ground', minTier: 'low',  tag: 'A-frame weapon rack, hall-of-arms yard (east)' },
  { url: 'anvil_forge', x:  17, z: 4, rotY: -1.5708, y: 'ground', minTier: 'full', tag: 'blacksmith anvil, stump, hammer and quench tub, hall-of-arms yard' },
  // ---- West yard rack (balances the east hall-of-arms cluster). ----
  { url: 'weapon_rack', x: -14, z: 9, rotY: 1.5708,  y: 'ground', minTier: 'full', tag: 'A-frame weapon rack, west yard' },
];

const buildPack = makeLandmarkPack('abbey-yard', PROP_TABLE);

export function buildAbbeyYard(game: Game): THREE.Group | null {
  const group = buildPack(game);
  // The training dummies are a runtime combat hook (real Mob records pushed into the live
  // EnemySystem), independent of the static dressing group. Guarded so a failure there
  // can never take the courtyard props — or the game — down with it.
  try {
    spawnTrainingDummies(game);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[landmarks:abbey-yard] training dummy spawn failed (skipping):', err);
  }
  return group;
}
