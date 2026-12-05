import type { Game, System } from '../state/types';

/** STUB (3b): DOM-projected hostile nameplates (red name + level + hp tick), 19 m cull. */
export class Nameplates implements System {
  name = 'nameplates';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
