import type { Game, System } from '../state/types';
import { RT, byId, el, clamp } from './Runtime';
import { MAP_LABELS } from './map/zones';
import { bakeZoneMap, ZB_HALF, ZB_M, type ZoneBake } from './map/zoneBake';
import { INK, boxHit, measureInk, paintCompass, paintInk, paintTornEdge, type Box } from './map/ink';
import { corpseBox, drawGlyph, paintCorpseMarker, paintPlayerArrow, type GlyphKind } from './map/glyphs';
import { objectiveTargets, paintRingArrow, questPins, servicePins } from './map/objectives';
import { corpsePoint, trackCorpse } from './map/corpse';
import { onTrackingChange, trackingOn } from './map/tracking';
import './map/map.css';

/** metres of ground across the window: whole valley → district → immediate area */
const VIEWS = [400, 250, 150];
const SIZE = 560;                  // canvas backing = CSS size, 1:1
const INSET = 30;                  // keep ink clear of the torn frame
/** static layer redraw cadence (the arrow itself composites every frame) */
const STATIC_DT = 1 / 15;

/**
 * BigMap (M) — the Classic zone map: a dedicated hand-painted parchment bake of the valley
 * (ui/map/zoneBake), torn frame, compass rose, small-cap lettering, gold objective pins,
 * live quest/tracking glyphs and a yaw-correct player arrow, with +/- zoom that stays
 * centred on the player the way Classic's map stays centred on the zone.
 *
 * Two layers: everything that only changes with zoom/quests/tracking is composed into an
 * offscreen parchment at 15 Hz, and every frame blits that and draws the arrow + the
 * objective chevrons on top — a 60 Hz arrow without repainting 1000 px of cartography.
 */
export class BigMap implements System {
  name = 'bigmap';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private panel!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private static_: HTMLCanvasElement | null = null;
  private bake: ZoneBake | null = null;
  open = false;
  private zoom = 0;
  private acc = 999;
  private dirty = true;
  private lastCentre: [number, number] = [-999, -999];

  init(game: Game): void {
    this.game = game;
    const panel = byId('bigmap');
    if (!panel) return;
    this.panel = panel;
    panel.innerHTML = '';
    panel.setAttribute('aria-label', 'World map');

    const head = el('div', 'bigmap-head', panel);
    el('div', 'bigmap-title pane-title', head, 'Elwynn Forest');
    el('div', 'bigmap-sub', head, 'Northshire Valley');
    const x = el('button', 'pane-close clickable', head, '✕');
    x.title = 'Close (M)';
    x.addEventListener('click', () => this.setOpen(false));

    const body = el('div', 'bigmap-body', panel);
    this.canvas = el('canvas', 'bigmap-canvas', body) as HTMLCanvasElement;
    this.canvas.width = SIZE; this.canvas.height = SIZE;
    const ctx = this.canvas.getContext('2d');
    if (ctx) this.ctx = ctx;

    const plus = el('button', 'bigmap-zoom bigmap-zoom-in clickable', body, '+');
    plus.id = 'bigmap-zoom-in';
    plus.title = 'Zoom in';
    // VIEWS is metres-across, widest first: MORE zoom = a HIGHER index.
    plus.addEventListener('click', () => this.setZoom(this.zoom + 1));
    const minus = el('button', 'bigmap-zoom bigmap-zoom-out clickable', body, '−');
    minus.id = 'bigmap-zoom-out';
    minus.title = 'Zoom out';
    minus.addEventListener('click', () => this.setZoom(this.zoom - 1));

    const foot = el('div', 'bigmap-foot', panel);
    const key = (glyph: string, color: string, label: string): void => {
      const row = el('span', 'legend-row', foot);
      el('span', 'legend-glyph', row, glyph).style.color = color;
      el('span', 'legend-text', row, label);
    };
    key('!', '#ffd100', 'quest offered');
    key('?', '#ffd100', 'ready to turn in');
    key('?', '#cfd6de', 'turn-in in progress');
    key('☠', '#cfd6de', 'where you died');
    el('span', 'legend-text', foot, 'M closes · +/- zoom');

    onTrackingChange(() => { this.dirty = true; });
    this.setOpen(false);
  }

  private setZoom(z: number): void {
    this.zoom = clamp(z, 0, VIEWS.length - 1);
    this.dirty = true;
    if (this.open) this.draw();
  }

  update(dt: number, _now: number): void {
    if (this.game.input.pressed('KeyM', 'bigmap')) this.setOpen(!this.open);
    if (!this.open || !this.ctx || RT.uiHidden) return;
    const p = this.game.player;
    if (p) trackCorpse(!!RT.combat?.playerDead, p.position.x, p.position.z, p.yaw);
    this.acc += dt;
    const moved = p
      ? Math.hypot(p.position.x - this.lastCentre[0], p.position.z - this.lastCentre[1]) > 0.6
      : false;
    if (this.acc >= STATIC_DT || this.dirty || moved) { this.acc = 0; this.dirty = true; }
    this.draw();
  }

  setOpen(v: boolean): void {
    this.open = v;
    if (this.panel) this.panel.classList.toggle('hidden', !v);
    this.game.bus.emit('ui.toggle', { panel: 'map', open: v });
    if (v) {
      if (!this.bake) this.bake = bakeZoneMap();          // paint the valley once, on first open
      this.game.bus.emit('sfx', { name: 'map_open' });
      this.dirty = true;
      this.draw();
    }
  }

  /** view metres, scale and the clamped centre for the current zoom + player position. */
  private view(px: number, pz: number): { s: number; cx: number; cz: number; viewM: number } {
    const viewM = VIEWS[this.zoom];
    const s = SIZE / viewM;
    const lim = Math.max(0, ZB_HALF - viewM / 2);
    return { s, cx: clamp(px, -lim, lim), cz: clamp(pz, -lim, lim), viewM };
  }

  private draw(): void {
    if (!this.ctx) return;
    const player = this.game.player;
    const px = player?.position.x ?? 0, pz = player?.position.z ?? 0;
    const v = this.view(px, pz);

    if (this.dirty || !this.static_) {
      this.acc = 0;
      this.dirty = false;
      this.lastCentre = [v.cx, v.cz];
      this.composeStatic(v.s, v.cx, v.cz, v.viewM);
    }

    const g = this.ctx;
    g.clearRect(0, 0, SIZE, SIZE);
    if (this.static_) g.drawImage(this.static_, 0, 0);
    else { g.fillStyle = '#241d16'; g.fillRect(0, 0, SIZE, SIZE); return; }

    // --- dynamic: objective chevrons + the player arrow (60 Hz) ---
    const ax = SIZE / 2 + (px - v.cx) * v.s, ay = SIZE / 2 + (pz - v.cz) * v.s;
    for (const t of objectiveTargets()) {
      const ox = SIZE / 2 + (t.x - v.cx) * v.s, oy = SIZE / 2 + (t.z - v.cz) * v.s;
      // Classic only puts an edge chevron on objectives you cannot currently see: a target
      // already on the map gets its dial, not a second pointer.
      if (ox > INSET && oy > INSET && ox < SIZE - INSET && oy < SIZE - INSET) continue;
      const dx = t.x - px, dz = t.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < 1) continue;
      const ux = dx / d, uz = dz / d;
      // far enough inside the torn edge that the frame never clips the chevron's nose
      const [ex, ey] = marchToFrame(ax, ay, ux, uz, INSET + 22);
      paintRingArrow(g, ex, ey, Math.atan2(uz, ux), 1.6);
    }
    if (player) paintPlayerArrow(g, ax, ay, player.yaw, 16);

    // the corpse marker goes on LAST: it shares the player's world point while dead, and it
    // floats above the arrow so both stay readable (see `corpseBox`).
    const dead = corpsePoint();
    if (dead) {
      const bx = SIZE / 2 + (dead.x - v.cx) * v.s, by = SIZE / 2 + (dead.z - v.cz) * v.s;
      if (bx > INSET - 8 && by > INSET - 8 && bx < SIZE - INSET + 8 && by < SIZE - INSET + 8) {
        paintCorpseMarker(g, bx, by, 22);
      }
    }
  }

  // -------------------------------------------------------------- static layer

  private composeStatic(s: number, cx: number, cz: number, viewM: number): void {
    const bake = this.bake;
    if (!bake) return;
    if (!this.static_) {
      const c = document.createElement('canvas');
      c.width = SIZE; c.height = SIZE;
      this.static_ = c;
    }
    const g = this.static_.getContext('2d');
    if (!g) return;

    const tx = (x: number): number => SIZE / 2 + (x - cx) * s;
    const tz = (z: number): number => SIZE / 2 + (z - cz) * s;

    g.clearRect(0, 0, SIZE, SIZE);
    g.fillStyle = '#241d16';                                 // opaque: the map is never empty
    g.fillRect(0, 0, SIZE, SIZE);
    g.imageSmoothingEnabled = true;
    // the field is ZB_M metres square, NOT `viewM` of it: the blit is the whole valley
    // placed so the view centre lands mid-window (viewM*s only ever matches at zoom 0).
    g.drawImage(bake.canvas, tx(-ZB_HALF), tz(-ZB_HALF), ZB_M * s, ZB_M * s);

    // --- glyphs first: they are the top draw layer in Classic, and the lettering
    //     declutterer gets to route around them ---
    const taken: Box[] = [
      { x: 0, y: 0, w: SIZE, h: INSET },                     // the name bar / top frame
      { x: 0, y: SIZE - INSET + 6, w: SIZE, h: INSET },      // the foot strip
      { x: SIZE - 96, y: SIZE - 96, w: 90, h: 90 },          // compass corner
      { x: SIZE - 48, y: 34, w: 44, h: 78 },                 // the +/- zoom buttons
    ];
    for (const p of questPins()) {
      const b = pinAt(g, p.x, p.z, p.kind === 'offer' ? 'questOffer'
        : p.kind === 'ready' ? 'questReady' : 'questProgress', tx, tz, 20);
      if (b) taken.push(b);
    }
    if (trackingOn()) {
      for (const sv of servicePins()) {
        const b = pinAt(g, sv.x, sv.z, sv.kind === 'vendor' ? 'vendor' : 'trainer', tx, tz, 18);
        if (b) taken.push(b);
      }
    }
    // reserve the corpse's space so no name is printed under it, but do NOT paint it here:
    // while you are dead the corpse is exactly under the player arrow, so the marker has to
    // be drawn after the arrow in the dynamic layer or it disappears behind it.
    const dead = corpsePoint();
    if (dead) {
      const bx = tx(dead.x), by = tz(dead.z);
      if (bx > INSET - 8 && by > INSET - 8 && bx < SIZE - INSET + 8 && by < SIZE - INSET + 8) {
        taken.push(corpseBox(bx, by, 22));
      }
    }
    // live objective points: a gold pin + the quest title in warm ink
    for (const t of objectiveTargets()) {
      const x = tx(t.x), y = tz(t.z);
      if (x < INSET || y < INSET || x > SIZE - INSET || y > SIZE - INSET) continue;
      objectiveDial(g, x, y, 13);
      taken.push({ x: x - 9, y: y - 9, w: 18, h: 18 });
      const o = { px: 11, track: 0.04, caps: false, align: 'center' as const, ...INK.title };
      const w = measureInk(g, t.label, o);
      const box = { x: x - w / 2 - 3, y: y - 30, w: w + 6, h: 15 };
      if (fits(box, taken)) {
        paintInk(g, t.label, x, y - 19, o);
        taken.push(box);
      }
    }

    // --- lettering: priority order, first come, no overlap ---
    const scale = Math.min(30, Math.max(11, 15 * Math.pow(400 / viewM, 0.45)));
    const ordered = [...MAP_LABELS].sort((a, b) => a.prio - b.prio);
    for (const lab of ordered) {
      const x = tx(lab.x), y = tz(lab.z);
      const px = scale * lab.size;
      const o = { px, track: lab.major ? 0.13 : 0.17, align: 'center' as const };
      if (lab.angle) {
        const w = measureInk(g, lab.text, o);
        const ca = Math.abs(Math.cos(lab.angle)), sa = Math.abs(Math.sin(lab.angle));
        const box = { x: x - (w * ca + px * sa) / 2, y: y - (w * sa + px * ca) / 2, w: w * ca + px * sa, h: w * sa + px * ca };
        if (x < 0 || y < 0 || x > SIZE || y > SIZE || !fits(box, taken)) continue;
        g.save();
        g.translate(x, y);
        g.rotate(lab.angle);
        paintInk(g, lab.text, 0, px * 0.34, o);
        g.restore();
        taken.push(box);
        continue;
      }
      const w = measureInk(g, lab.text, o);
      const box = { x: x - w / 2 - 2, y: y - px - 2, w: w + 4, h: px + 6 };
      if (x < INSET - 20 || y < INSET || x > SIZE - INSET + 20 || y > SIZE - INSET + 10 || !fits(box, taken)) continue;
      paintInk(g, lab.text, x, y, o);
      taken.push(box);
    }

    // --- frame chrome last: torn edge, then the compass sitting inside it ---
    paintTornEdge(g, SIZE, SIZE, 11, 91);
    paintCompass(g, SIZE - 58, SIZE - 58, 24);
  }
}

/** Would this ink box still be readable — i.e. does it clear everything already placed? */
function fits(box: Box, taken: Box[]): boolean {
  return !taken.some((b) => boxHit(box, b, 3));
}

/** March from (ax,ay) along (ux,uz) to the inside edge of the map frame. */
function marchToFrame(ax: number, ay: number, ux: number, uz: number, inset: number): [number, number] {
  const lo = inset, hi = SIZE - inset;
  let t = Infinity;                                 // a unit vector always leaves the frame
  if (ux > 1e-6) t = Math.min(t, (hi - ax) / ux);
  if (ux < -1e-6) t = Math.min(t, (lo - ax) / ux);
  if (uz > 1e-6) t = Math.min(t, (hi - ay) / uz);
  if (uz < -1e-6) t = Math.min(t, (lo - ay) / uz);
  return [ax + ux * t, ay + uz * t];
}

/** Blit one Classic icon at a world point; returns its screen box, or null if off-map. */
function pinAt(
  g: CanvasRenderingContext2D, x: number, z: number, kind: GlyphKind,
  tx: (v: number) => number, tz: (v: number) => number, px: number,
): Box | null {
  const sx = tx(x), sy = tz(z);
  if (sx < INSET - 8 || sy < INSET - 14 || sx > SIZE - INSET + 8 || sy > SIZE - INSET + 8) return null;
  drawGlyph(g, kind, sx, sy - px * 0.55, px);                // floats over the NPC's head
  return { x: sx - px / 2, y: sy - px * 1.06, w: px, h: px };
}

/** Classic's quest dial: a gold ring + lozenge marking an objective point on the map. */
function objectiveDial(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.save();
  g.lineJoin = 'round';
  g.beginPath(); g.arc(x + 1.5, y + 2.5, r, 0, Math.PI * 2);
  g.fillStyle = 'rgba(0,0,0,.5)'; g.fill();
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = '#c9a13c'; g.fill();
  g.lineWidth = 2; g.strokeStyle = 'rgba(20,12,2,.9)'; g.stroke();
  g.beginPath(); g.arc(x, y, r * 0.68, 0, Math.PI * 2);
  g.fillStyle = '#ffe27a'; g.fill();
  g.beginPath();
  g.moveTo(x, y - r * 0.5); g.lineTo(x + r * 0.36, y); g.lineTo(x, y + r * 0.5); g.lineTo(x - r * 0.36, y);
  g.closePath();
  g.fillStyle = '#6b4a12'; g.fill();
  g.restore();
}
