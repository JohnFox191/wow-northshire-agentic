import type { Game, System } from '../state/types';

/** STUB (3b): golden pillar + ring shockwave + Level N! toast on 'levelup'. */
export class LevelUpFx implements System {
  name = 'levelupfx';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
