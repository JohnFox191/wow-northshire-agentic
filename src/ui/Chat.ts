import type { Game, System } from '../state/types';

/** STUB (3b): chat/combat log (General/Combat tabs, colored lines) fed by bus 'chat'. */
export class Chat implements System {
  name = 'chat';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
