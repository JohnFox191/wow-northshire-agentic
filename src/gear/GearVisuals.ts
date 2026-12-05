/**
 * GearVisuals — LANE CHILD `gear-progression` owns this file and everything under src/gear/.
 *
 * Skeleton mounts, does nothing, is boot-safe. Replace the body; keep the shape FeelHost drives.
 *
 * Rules the child must keep:
 *  · attach wearables to the LIVE hero rig through src/gear/HeroSockets.ts (find sockets by name,
 *    authored fallback otherwise). NEVER edit src/entities/builders/Human.ts or any art lane file;
 *  · stats go through wrappers installed on the combat instance (damage dealt / damage taken) —
 *    never edit ability numbers or src/data/**, which the gameplay-data lane owns;
 *  · emit `gear.equipped` (src/feel/contract.ts) so the text layer can announce the upgrade.
 */
import type { Game } from '../state/types';
import type { FeelDebug } from '../feel/FeelHost';

export class GearVisuals {
  readonly name = 'gear';
  private db: FeelDebug | null = null;

  attachDebug(d: FeelDebug): void { this.db = d; }

  init(_game: Game): void {
    void this.db;
  }

  update(_dt: number, _now: number): void {}
}
