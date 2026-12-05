/**
 * Vineyards — grape-culture + Defias dressing for the SE vineyards and Garrick's
 * shack (lane world-landmarks-forma, family `vineyards`).
 *
 * ASSETS: public/models/landmarks/vineyards/*.glb.
 * OWNERSHIP: this file belongs to the forma-vineyards L3 worker; shared placement
 * semantics live in ./PropTable.ts and are frozen. The Garrick/NPC models and the
 * existing defias_camp rows in src/world/FormaProps.ts are NOT yours — do not
 * duplicate them, place your new props around them.
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';

/** THE PLACEMENT TABLE (filled by forma-vineyards). See AbbeyYard.ts for row semantics. */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- filled by the forma-vineyards L3 worker ----
];

const buildPack = makeLandmarkPack('vineyards', PROP_TABLE);

export function buildVineyards(game: Game): THREE.Group | null {
  return buildPack(game);
}
