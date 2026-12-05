import type { Game, System, MobHandle } from '../state/types';
import { SPAWNS } from '../data/spawns';

/**
 * STUB (implementer 3b implements fully): mob spawns + AI FSM (lore §5/§6):
 * defensive vs hostile aggro, leash, packs (linked assist), kobold flee w/ "Yiieeeee! Me run!",
 * death → corpse → loot → respawn. Publishes mob.died / combat.* / mob.aggro events.
 */
export class EnemySystem implements System {
  name = 'enemies';
  game!: Game;  constructor(game: Game) { this.game = game; }

  mobs: MobHandle[] = [];

  init(game: Game): void {
    this.game = game;
    void SPAWNS; // 3b: instantiate all spawn groups
  }

  update(_dt: number, _now: number): void { /* 3b: AI tick */ }

  targetableMobs(): MobHandle[] { return this.mobs.filter((m) => m.alive && m.targetable); }
}
