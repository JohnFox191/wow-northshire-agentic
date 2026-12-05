import './vfx.css'; // feedback-layer skin (split from ui.css; loaded after hud2.css)
import type { Game, System } from '../state/types';
import { RT, byId, el } from './Runtime';

/**
 * LevelUpFx — the non-negotiable milestone: golden pillar + ring shockwave + "Level N!"
 * toast on the `levelup` event (plan §8). The fanfare itself lives in AudioEngine.
 */
export class LevelUpFx implements System {
  name = 'levelupfx';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private fx!: HTMLElement;
  private toast!: HTMLElement;
  private timer = 0;

  init(game: Game): void {
    this.game = game;
    const root = byId('ui-root');
    if (!root) return;
    this.fx = byId('levelup-fx') ?? el('div', 'hidden', root);
    this.fx.innerHTML = '<div class="lu-pillar"></div><div class="lu-ring"></div><div class="lu-sparkles"></div>';
    this.toast = el('div', 'levelup-toast hidden', root);

    game.bus.on('levelup', (p) => this.show(p.level));
  }

  update(dt: number, _now: number): void {
    if (this.timer <= 0) return;
    this.timer -= dt;
    if (this.timer <= 0) {
      this.fx.classList.add('hidden');
      this.toast.classList.add('hidden');
    }
  }

  private show(level: number): void {
    if (!this.fx) return;
    this.fx.classList.remove('hidden');
    this.fx.classList.remove('play');
    void this.fx.offsetWidth;
    this.fx.classList.add('play');
    this.toast.textContent = `Level ${level}!`;
    this.toast.classList.remove('hidden', 'play');
    void this.toast.offsetWidth;
    this.toast.classList.add('play');
    this.timer = 2.6;
    this.game.bus.emit('sfx', { name: 'levelup' });
    this.game.bus.emit('chat', { channel: 'system', text: `Level ${level}! The valley seems a little less daunting.` });
    void RT;
  }
}
