/**
 * The death-point marker. Classic leaves a marker where you died until you release; the
 * engine's own deathPos is private to CombatSystem, so both map surfaces feed the SAME
 * tracker from their update() and read one shared point.
 */
export interface CorpsePoint { x: number; z: number; yaw: number }

let point: CorpsePoint | null = null;
let seenDead = false;

/** Rising edge captures the corpse, falling edge (Release Spirit) clears it. */
export function trackCorpse(dead: boolean, x: number, z: number, yaw: number): void {
  if (dead && !seenDead) { point = { x, z, yaw }; seenDead = true; }
  else if (dead) point = { x, z, yaw };
  else if (seenDead) { point = null; seenDead = false; }
}

export function corpsePoint(): CorpsePoint | null { return point; }

// Read-only playtest seam for the lane evidence driver (a marker that is not in the DOM
// cannot be asserted from pixels alone); nothing in the shipped game path reads it.
if (typeof window !== 'undefined') {
  const w = window as unknown as { __WOW_MAP_DEBUG__?: { corpse(): CorpsePoint | null } };
  w.__WOW_MAP_DEBUG__ = { corpse: () => point };
}
