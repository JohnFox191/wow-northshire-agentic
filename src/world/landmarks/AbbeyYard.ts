/**
 * AbbeyYard — Stormwind courtyard dressing for the Abbey yard/plaza (lane
 * world-landmarks-forma, family `abbey-yard`).
 *
 * ASSETS: public/models/landmarks/abbey-yard/*.glb (this family's url column is the
 * bare file name; PropTable composes the path).
 * OWNERSHIP: this file belongs to the forma-abbey-yard L3 worker. The shared
 * placement semantics (tier gate, grounding, perf tags) live in ./PropTable.ts and
 * are frozen. Extra runtime behaviour (training-dummy combat hook) goes in
 * ./TrainingDummy.ts — also this family's file — and is wired from buildAbbeyYard().
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { makeLandmarkPack, type LandmarkSpec } from './PropTable';

/**
 * THE PLACEMENT TABLE (filled by forma-abbey-yard).
 * Row semantics: y:'ground' samples ctx.y (honours the Abbey terrace/cobble surface).
 * Tier policy: 'minimal' only for hero items; dressing defaults to 'low'/'full'.
 * Example row:
 *   { url: 'lion_banner', x: -8, z: 22, rotY: 1.5708, y: 'ground', minTier: 'low', tag: 'Stormwind lion banner, west yard post' },
 */
const PROP_TABLE: readonly LandmarkSpec[] = [
  // ---- filled by the forma-abbey-yard L3 worker ----
];

const buildPack = makeLandmarkPack('abbey-yard', PROP_TABLE);

export function buildAbbeyYard(game: Game): THREE.Group | null {
  return buildPack(game);
}
