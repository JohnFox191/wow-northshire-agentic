import type { SpawnDef } from '../state/types';
import { LANDMARKS } from './layout';

/**
 * STUB (implementer 3b fills): mob spawn tables per lore §6.
 * Classic aggro flags: kobolds/wolves defensive; Defias/Garrick hostile (12 m).
 */
export const SPAWNS: SpawnDef[] = [
  { kind: 'timber_wolf', count: 2, center: LANDMARKS.wolfSpot1, radius: 22, packId: 'wolfA', respawn: 25 },
  { kind: 'kobold_vermin', count: 5, center: { x: 2, z: -52 }, radius: 26, respawn: 15 },
];
