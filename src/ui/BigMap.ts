import type { Game, System } from '../state/types';

/** STUB (3b): M-key parchment world map with landmarks + player arrow. */
export class BigMap implements System {
  name = 'bigmap';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
