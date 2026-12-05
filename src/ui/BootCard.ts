import type { Game, System } from '../state/types';
import { RT, byId, el } from './Runtime';

/**
 * BootCard — parchment loading card (plan §8): title, lore tip, controls, and the
 * first-gesture gate that lets AudioEngine start. Clicking anywhere dismisses it.
 */
export class BootCard implements System {
  name = 'bootcard';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private card!: HTMLElement;
  private started = false;

  init(game: Game): void {
    this.game = game;
    const card = byId('boot-card');
    if (!card) { this.begin(); return; }
    this.card = card;
    card.innerHTML = '';
    const inner = el('div', 'boot-inner', card);
    el('div', 'boot-crest', inner);
    el('div', 'boot-title', inner, 'NORTHSHIRE VALLEY');
    el('div', 'boot-sub', inner, 'Elwynn Forest · Classic 1.12 · Levels 1–5');
    el('div', 'boot-rule', inner);
    el('p', 'boot-tip', inner,
      '“I hope you strapped your belt on tight, young Warrior, because there is work to do here in Northshire. And I don\'t mean farming.” — Deputy Willem');
    const keys = el('ul', 'boot-keys', inner);
    const row = (k: string, v: string) => {
      const li = el('li', '', keys);
      el('b', '', li, k);
      el('span', '', li, v);
    };
    row('W A S D', 'move · Shift run');
    row('Right-drag', 'orbit camera · Wheel zoom');
    row('Tab / Click', 'target · Right-click attacks');
    row('1 – 6', 'abilities · E interacts');
    row('L  M  B  H', 'quests · map · bags · hide UI');
    const go = el('button', 'boot-go clickable', inner, 'Click to begin');
    go.addEventListener('click', (e) => { e.stopPropagation(); this.begin(); });
    card.addEventListener('click', () => this.begin());
  }

  update(): void { /* event driven */ }

  private begin(): void {
    if (this.started) return;
    this.started = true;
    RT.phase = 'play';
    if (this.card) {
      this.card.classList.add('done');
      this.card.removeEventListener('click', () => this.begin());
    }
    this.game.bus.emit('game.phase', { phase: 'play' });
    this.game.bus.emit('sfx', { name: 'boot' });
    this.game.bus.emit('chat', { channel: 'quest', text: 'A Threat Within — speak with Deputy Willem at the gate.' });
    RT.audio?.enableFromGesture();
  }
}
