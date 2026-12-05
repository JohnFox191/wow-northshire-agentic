import type { Game, System } from '../state/types';

/** STUB (3b): player frame (hp/rage), target frame, action bars 1-6 + GCD sweeps, XP bar, buff row, bag bar. */
export class Hud implements System {
  name = 'hud';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
