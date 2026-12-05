import type { Game, System } from '../state/types';
import { byId, el, dist2D } from './Runtime';
import { mapPx } from './mapBake';
import { objectiveTargets, valleyBake } from './Minimap';

/**
 * BigMap (M) — the parchment zone map: the same baked valley as the minimap, drawn larger
 * with a torn-parchment frame, landmark legend, player arrow and quest objective arrows.
 */
export class BigMap implements System {
  name = 'bigmap';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private panel!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  open = false;
  private acc = 0;

  init(game: Game): void {
    this.game = game;
    const root = byId('ui-root');
    const panel = byId('bigmap');
    if (!panel || !root) return;
    this.panel = panel;
    panel.innerHTML = '';
    const head = el('div', 'pane-title', panel, 'Elwynn Forest — Northshire Valley');
    const x = el('button', 'pane-close clickable', head, '✕');
    x.addEventListener('click', () => this.setOpen(false));
    const body = el('div', 'bigmap-body', panel);
    this.canvas = el('canvas', 'bigmap-canvas', body) as HTMLCanvasElement;
    this.canvas.width = 560; this.canvas.height = 560;
    const ctx = this.canvas.getContext('2d');
    if (ctx) this.ctx = ctx;
    const legend = el('div', 'bigmap-legend', body);
    const item = (glyph: string, color: string, label: string) => {
      const rowEl = el('div', 'legend-row', legend);
      el('span', 'legend-glyph', rowEl, glyph).style.color = color;
      el('span', 'legend-text', rowEl, label);
    };
    item('✚', '#f0e6c8', 'Northshire Abbey & courtyard');
    item('⛏', '#d8c48a', 'Echo Ridge Mine — kobolds');
    item('❧', '#8fd06a', 'Northshire Vineyards — Defias');
    item('▲', '#9fd8ff', 'Wolf packs, north meadows');
    item('⚑', '#7fa8ff', 'South gate — the road to Goldshire');
    this.setOpen(false);
  }

  update(dt: number, _now: number): void {
    if (this.game.input.pressed('KeyM')) this.setOpen(!this.open);
    if (!this.open) return;
    this.acc += dt;
    if (this.acc < 0.15) return;
    this.acc = 0;
    this.draw();
  }

  setOpen(v: boolean): void {
    this.open = v;
    if (this.panel) this.panel.classList.toggle('hidden', !v);
    this.game.bus.emit('ui.toggle', { panel: 'map', open: v });
    if (v) { this.game.bus.emit('sfx', { name: 'map_open' }); this.draw(); }
  }

  private draw(): void {
    if (!this.ctx) return;
    const g = this.ctx, size = this.canvas.width;
    const bake = valleyBake();
    const viewM = 340;                                  // metres across the map
    const s = size / viewM;
    const centre = size / 2;
    const [ox, oz] = mapPx(0, 0);
    g.clearRect(0, 0, size, size);
    g.fillStyle = '#2b3a22';
    g.fillRect(0, 0, size, size);
    g.drawImage(bake.canvas, 0, 0, bake.size, bake.size,
      centre - (ox) * s, centre - (oz) * s, bake.size * s, bake.size * s);

    // parchment wash + edge burn
    g.fillStyle = 'rgba(210,190,140,.16)';
    g.fillRect(0, 0, size, size);
    const vg = g.createRadialGradient(centre, centre, size * 0.32, centre, centre, size * 0.62);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(60,40,15,.55)');
    g.fillStyle = vg;
    g.fillRect(0, 0, size, size);

    const player = this.game.player;
    if (player) {
      const px = centre + player.position.x * s, pz = centre + player.position.z * s;
      g.save();
      g.translate(px, pz);
      g.rotate(Math.atan2(Math.sin(player.yaw), -Math.cos(player.yaw)));
      g.fillStyle = '#ffffff'; g.strokeStyle = '#2a2a2a'; g.lineWidth = 1.6;
      g.beginPath(); g.moveTo(0, -11); g.lineTo(7.6, 8.6); g.lineTo(0, 5); g.lineTo(-7.6, 8.6);
      g.closePath(); g.fill(); g.stroke();
      g.restore();

      // quest objective arrows
      for (const t of objectiveTargets()) {
        const tx = centre + t.x * s, tz = centre + t.z * s;
        const d = dist2D(player.position.x, player.position.z, t.x, t.z);
        const ang = Math.atan2(t.z - player.position.z, t.x - player.position.x);
        g.save();
        g.translate(centre + Math.cos(ang) * Math.min(d * s, centre - 22), centre + Math.sin(ang) * Math.min(d * s, centre - 22));
        g.rotate(ang);
        g.fillStyle = '#ffd100'; g.strokeStyle = '#5a340b'; g.lineWidth = 1.2;
        g.beginPath(); g.moveTo(9, 0); g.lineTo(-6, -7); g.lineTo(-6, 7); g.closePath();
        g.fill(); g.stroke();
        g.restore();
        g.fillStyle = 'rgba(255,209,0,.85)';
        g.font = '11px Georgia';
        g.fillText(t.label, Math.min(size - 120, tx + 8), Math.max(14, tz - 8));
      }
    }
  }
}
