import type { Game, System } from '../state/types';
import { RT, el, byId, project, newScreenPos, type ScreenPos } from '../ui/Runtime';

interface Slot { node: HTMLElement; life: number; sx: number; sy: number; used: boolean }

const POOL = 40;
const LIFE = 1.35;

/**
 * FloatingText — 40 pooled DOM nodes. Screen position is captured once at spawn
 * (Classic combat text is screen-space anyway) and the rise+fade is a CSS animation,
 * so a full screen of numbers costs zero per-frame layout.
 */
export class FloatingText implements System {
  name = 'floaters';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private slots: Slot[] = [];
  private cursor = 0;
  private pos: ScreenPos = newScreenPos();

  init(game: Game): void {
    this.game = game;
    RT.floaters = this;
    const host = byId('floaters');
    if (!host) return;
    for (let i = 0; i < POOL; i++) {
      const node = el('div', 'floater', host);
      node.style.display = 'none';
      this.slots.push({ node, life: 0, sx: 0, sy: 0, used: false });
    }
  }

  spawn(text: string, worldPos: { x: number; y: number; z: number }, kind: 'player' | 'crit' | 'taken' | 'xp' | 'miss'): void {
    if (!this.game || RT.uiHidden) return;
    const game = this.game;
    project(game, worldPos.x, worldPos.y, worldPos.z, this.pos);
    if (!this.pos.onScreen) return;

    const slot = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % POOL;
    // jitter so stacked numbers stay readable
    const jx = (Math.random() - 0.5) * 26;
    const jy = (Math.random() - 0.5) * 12;
    slot.node.className = `floater ${kind}`;
    slot.node.textContent = text;
    slot.sx = this.pos.x + jx;
    slot.sy = this.pos.y + jy;
    slot.life = LIFE;
    slot.used = true;
    slot.node.style.display = 'block';
    slot.node.style.left = `${slot.sx}px`;
    slot.node.style.top = `${slot.sy}px`;
    // restart the CSS animation
    slot.node.classList.remove('rise');
    void slot.node.offsetWidth;
    slot.node.classList.add('rise');
  }

  update(dt: number, _now: number): void {
    for (const s of this.slots) {
      if (!s.used) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.used = false;
        s.node.style.display = 'none';
      }
    }
  }
}
