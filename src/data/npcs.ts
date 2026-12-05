import type { NpcDef } from '../state/types';
import { ABBEY, LANDMARKS } from './layout';

/**
 * STUB (implementer 3b fills): lore §4 roster, positions from data/layout.ts.
 * Minimum ids the quest system requires: willem, mcbride, eagan, milly, neals.
 */
export const NPCS: NpcDef[] = [
  {
    id: 'willem', name: 'Deputy Willem', role: 'deputy',
    pos: { x: ABBEY.gate.x + 2, z: ABBEY.gate.z - 2 }, facing: Math.PI,
    quests: [], model: 'human_m_blue',
  },
  {
    id: 'mcbride', name: "Marshal McBride", title: 'Military Quartermaster', role: 'marshal',
    pos: { x: ABBEY.northDoor.x + 3, z: ABBEY.northDoor.z + 2 }, facing: 0,
    quests: [], turnIns: [], model: 'human_m_mail',
  },
];

// Convenience re-exports so npcs can be authored near layout constants.
export { LANDMARKS };
