import type { Game, System } from '../state/types';

/** STUB (3b): parchment quest log (L) with objectives, rewards, choice radios, close X. */
export class QuestLog implements System {
  name = 'questlog';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
