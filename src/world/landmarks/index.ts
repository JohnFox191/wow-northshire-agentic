/**
 * Landmark packs — round-3 Forma families (lane world-landmarks-forma).
 *
 * buildLandmarkPacks(game) is the ONE call site: like buildFormaProps it MUST run
 * AFTER game.start() (World.init creates the HeightField ctx.y reads). It returns a
 * single named group holding one subgroup per family, so a missing/failing family
 * degrades to its subgroup being absent, never to a boot failure.
 *
 * The ?noforms=1 perf seam kills these packs too (same flag as FormaProps): the
 * harness diffs prop cost by toggling one seam, not four.
 *
 * OWNER: world-landmarks-forma lane orchestrator. Family files are owned by their
 * L3 workers; wiring stays here.
 */
import * as THREE from 'three';
import type { Game } from '../../state/types';
import { buildAbbeyYard } from './AbbeyYard';
import { buildVineyards } from './Vineyards';
import { buildMineProps } from './MineProps';
import { buildRoadMarkers } from './RoadMarkers';

export function buildLandmarkPacks(game: Game): THREE.Group | null {
  const group = new THREE.Group();
  group.name = 'landmarkPacks';

  // Same perf seam as FormaProps: ?noforms=1 places nothing at all. ?noland=1 disables
  // ONLY these round-3 landmark packs (shipped formaProps dressing stays), so one build
  // yields honest before/after pairs at an identical pose in a single playtest run.
  const qs = new URLSearchParams(location.search);
  const truthy = (k: string) => ['1', 'true', 'yes'].includes((qs.get(k) || '').toLowerCase());
  if (truthy('noforms') || truthy('noland')) return group;

  for (const build of [buildAbbeyYard, buildVineyards, buildMineProps, buildRoadMarkers]) {
    try {
      const g = build(game);
      if (g) group.add(g);
    } catch (err) {
      // a broken family must cost a prop, never the game
      // eslint-disable-next-line no-console
      console.warn('[landmarks] family pack failed to build (skipping):', err);
    }
  }
  return group;
}
