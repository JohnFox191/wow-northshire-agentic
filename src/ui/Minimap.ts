import type { Game, System } from '../state/types';

/** STUB (3b): circular minimap canvas — prebaked valley paint + player arrow + quest ring arrows + zoom. */
export class Minimap implements System {
  name = 'minimap';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
