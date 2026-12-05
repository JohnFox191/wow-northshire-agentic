/**
 * RoadMarkers — valley wayfinding + edge dressing: signposts, stone boundary
 * walls, fences/bridges, wolf den rocks (lane world-landmarks-forma, family `road`).
 *
 * ASSETS: public/models/landmarks/road/*.glb.
 * OWNERSHIP: this file belongs to the forma-road-markers L3 worker; shared placement
 * semantics live in ./PropTable.ts and are frozen. Do not duplicate existing
 * FormaProps.ts rows (waygate_arch, timber piles, well) or block road splines
 * (ROADS in src/data/layout.ts) with solid walls — props never need collision here.
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';

/** THE PLACEMENT TABLE (filled by forma-road-markers). See AbbeyYard.ts for row semantics. */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- filled by the forma-road-markers L3 worker ----
];

const buildPack = makeLandmarkPack('road', PROP_TABLE);

export function buildRoadMarkers(game: Game): THREE.Group | null {
  return buildPack(game);
}
