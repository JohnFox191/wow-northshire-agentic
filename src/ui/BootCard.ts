import type { Game, System } from '../state/types';

/** STUB (3b): boot/loading card ("Loading Northshire…" + lore tip + click-to-start gating audio). */
export class BootCard implements System {
  name = 'bootcard';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void {
    this.game = game;
    const card = document.getElementById('boot-card');
    if (card) card.classList.add('done'); // 3b: proper loading card with lore tip + click gate
  }
  update(_dt: number, _now: number): void { /* 3b */ }
}
