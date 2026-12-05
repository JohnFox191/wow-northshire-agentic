import type { Game, System, MobHandle } from '../state/types';

/**
 * STUB (implementer 3b implements fully): targeting (Tab/click/range), auto-attack, rage,
 * abilities 1-6 (Charge/Heroic Strike/Intimidating Shout/Rend/Healing Aid), GCD, crit,
 * player damage, death/respawn. Emits combat.*, rage.changed, health.changed, xp.gained, levelup.
 * Public API (frozen): playerHp, playerRage, level, xp, target.
 */
export class CombatSystem implements System {
  name = 'combat';
  game!: Game;  constructor(game: Game) { this.game = game; }

  playerHp = 100; playerHpMax = 100;
  playerRage = 0; rageMax = 100;
  level = 1; xp = 0;
  target: MobHandle | null = null;

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }

  addXp(amount: number): void { void amount; /* 3b: curve + levelup */ }
}
