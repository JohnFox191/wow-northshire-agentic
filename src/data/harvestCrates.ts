import type { Vec2 } from '../state/types';
import { LANDMARKS } from './layout';

/**
 * HARVEST NODE PLACEMENT — the interactable grape crates of Milly's Harvest (lore §5, quest 3904).
 *
 * OWNED BY THE lore-quests-npcs LANE. LootSystem (src/combat/Loot.ts) builds and harvests these;
 * it no longer hard-codes the positions, so content work can move, add or remove crates without
 * editing the loot lane's interaction code (docs/QA_ROUND3_FEEDBACK.md lane table gives loot code to
 * fix-loot-quests-mine and this placement to lore-quests-npcs).
 *
 * `item` is what the node yields and therefore which quest counter it feeds
 * (`loot:<item>`); `respawn` is seconds until the node is refilled, because a harvest
 * objective must never become unfinishable through player eagerness.
 */
export interface HarvestSpot {
  id: string;
  pos: Vec2;
  /** item id granted by this node (must exist in data/items.ts or a content chain's `items`) */
  item: string;
  respawn?: number;
  /** short present-tense label for the interact affordance, e.g. 'Grape crate' */
  label?: string;
  /** the line this node answers with when nothing wants its yield — Classic never drops a click
   *  silently, and `tools/gameplay_smoke.cjs` asserts the Milly flavour specifically. */
  flavour?: string;
  /** true when the model should read as OPEN (the vintage is already in the crate) */
  open?: boolean;
  /** yaw in radians; omitted = the staggered per-index rotation LootSystem applies */
  rotation?: number;
}

const V = LANDMARKS.vineyard;

/** Milly's own line, quoted by every crate of her vintage (lore §4/§5, quest 3904). */
const MILLY_FLAVOUR = 'A crate of Milly Osworth\'s grapes — she will want these back.';

/** The eight crates of Milly's Harvest, tucked along the five trellis rows (plan §2). */
const millyCrate = (n: number, dx: number, dz: number): HarvestSpot => ({
  id: `crate_${n}`, pos: { x: V.x + dx, z: V.z + dz },
  item: 'millys_harvest', label: 'Crate of grapes', flavour: MILLY_FLAVOUR,
});

export const HARVEST_SPOTS: HarvestSpot[] = [
  millyCrate(1, -9, -5), millyCrate(2, -3, -6), millyCrate(3, 4, -4), millyCrate(4, 10, -1),
  millyCrate(5, -8, 3), millyCrate(6, -1, 5), millyCrate(7, 6, 6), millyCrate(8, 12, 8),
];

/** Flavour barrels near the crate row — scenery, never interactable. */
export const VINEYARD_BARRELS: Vec2[] = [
  { x: V.x - 12, z: V.z + 1 },
  { x: V.x + 14, z: V.z + 3 },
  { x: V.x + 1, z: V.z - 10 },
];
