/**
 * MineProps — Echo Ridge Mine yard dressing: rails, ore nodes, timber struts,
 * hanging lanterns (lane world-landmarks-forma, family `mine`).
 *
 * ASSETS: public/models/landmarks/mine/*.glb. NOTE: /models/mine_cart.glb already
 * ships (see src/models/README.md) and is currently UNPLACED — reuse it via the
 * absolute-url exception in your file rather than re-modelling a cart, and place
 * new variants under your own family directory.
 * OWNERSHIP: this file belongs to the forma-mine-props L3 worker; shared placement
 * semantics live in ./PropTable.ts and are frozen. Mine WALKABILITY/cave interior
 * code (src/world/Mine.ts / EchoRidge) belongs to fix-loot-quests-mine — props only.
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';

/** THE PLACEMENT TABLE (filled by forma-mine-props). See AbbeyYard.ts for row semantics. */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- filled by the forma-mine-props L3 worker ----
];

const buildPack = makeLandmarkPack('mine', PROP_TABLE);

export function buildMineProps(game: Game): THREE.Group | null {
  return buildPack(game);
}
