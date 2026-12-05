import type { Game, System } from '../state/types';

/** STUB (3b): NPC dialogue/quest-offer/turn-in window w/ verbatim text + Accept/Complete buttons. */
export class Dialogue implements System {
  name = 'dialogue';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
