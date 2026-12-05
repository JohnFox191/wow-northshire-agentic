import type { Game, System } from '../state/types';

/**
 * STUB (implementer 3b implements fully): 100% procedural WebAudio — pastoral Elwynn music,
 * wind/birds/river/mine beds, combat/UI/level-up ear-cons (plan §9). Start on first gesture.
 */
export class AudioEngine implements System {
  name = 'audio';
  game!: Game;  constructor(game: Game) { this.game = game; }

  init(game: Game): void { this.game = game; }
  update(_dt: number, _now: number): void { /* 3b */ }
}
