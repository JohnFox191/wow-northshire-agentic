import type { Game, System } from '../state/types';

/** STUB (3b): pooled DOM floating combat text projected from world positions. */
export class FloatingText implements System {
  name = 'floaters';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
  spawn(text: string, worldPos: { x: number; y: number; z: number }, kind: 'player' | 'crit' | 'taken' | 'xp' | 'miss'): void {
    void text; void worldPos; void kind; // 3b
  }
}
