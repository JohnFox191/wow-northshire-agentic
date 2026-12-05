import type { Game, System } from '../state/types';

/** STUB (3b): corpse click → loot window; quest-item routing; money; bag pane (B). */
export class LootSystem implements System {
  name = 'loot';
  game!: Game;  constructor(game: Game) { this.game = game; }

  bag: { item: string; count: number }[] = [];
  moneyCopper = 0;
  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
