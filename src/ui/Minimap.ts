import type { Game, System } from '../state/types';
import { RT, byId, clamp, el } from './Runtime';
import { bakeValleyMap, MAP_M, type MapBake } from './mapBake';
import { zoneName } from './map/zones';
export { ZONES, zoneName } from './map/zones';
import { drawGlyph, glyphSprite, paintCorpseMarker, paintPlayerArrow, type GlyphKind } from './map/glyphs';
import { objectiveTargets, paintRingArrow, questPins, servicePins, type PinKind } from './map/objectives';
import { corpsePoint, trackCorpse } from './map/corpse';
import { onTrackingChange, toggleTracking, trackingOn } from './map/tracking';

/** zoom presets in metres of ground across the disc (Classic-style 3 levels) */
const ZOOMS = [150, 96, 60];

export type { ObjectiveTarget } from './map/objectives';
export { objectiveTargets } from './map/objectives';

let baked: MapBake | null = null;
function valleyBake(): MapBake {
  if (!baked) baked = bakeValleyMap();
  return baked;
}

const PIN_GLYPH: Record<PinKind, GlyphKind> = {
  offer: 'questOffer', ready: 'questReady', progress: 'questProgress',
};

/**
 * Minimap — 150 px parchment disc (plan §8): pre-baked valley paint, gold filigree ring,
 * N compass, lowercase-lead "Elwynn forest" banner, working +/- zoom, white player arrow,
 * enemy dots and quest-objective arrows pinned to the ring edge. On top of the terrain, in
 * Classic's order and with a dark drop shadow, sit the !/? quest icons, the tracking-gated
 * vendor/trainer icons and the corpse marker. Redrawn at 10 Hz.
 */
export class Minimap implements System {
  name = 'minimap';
  game!: Game;
  constructor(game: Game) { this.game = game; }

  private canvas!: HTMLCanvasElement;
  private ctx!: CanvasRenderingContext2D;
  private zoom = 0;
  private acc = 0;
  private bake!: MapBake;

  init(game: Game): void {
    this.game = game;
    this.bake = valleyBake();
    const c = byId('minimap') as HTMLCanvasElement | null;
    if (!c) return;
    this.canvas = c;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    this.ctx = ctx;

    const wrap = byId('minimap-wrap');
    if (wrap) {
      const plus = el('button', 'mm-zoom mm-zoom-in clickable', wrap, '+');
      plus.id = 'minimap-zoom-in';
      plus.title = 'Zoom in';
      // ZOOMS is metres-across, widest first, so MORE zoom = a HIGHER index. The shipped
      // handler had this backwards, which made "+" a no-op from the default disc.
      plus.addEventListener('click', () => this.setZoom(this.zoom + 1));
      const minus = el('button', 'mm-zoom mm-zoom-out clickable', wrap, '−');
      minus.id = 'minimap-zoom-out';
      minus.title = 'Zoom out';
      minus.addEventListener('click', () => this.setZoom(this.zoom - 1));
      const n = el('div', 'mm-compass', wrap, 'N');
      n.id = 'minimap-n';
      const zone = byId('zone-label');
      if (zone && !zone.textContent) zone.textContent = 'Elwynn forest';
      this.buildTrackingButton(wrap);
    }
    onTrackingChange(() => this.draw());
  }

  /** Classic's corner tracking button: unpressed = quest icons only. */
  private buildTrackingButton(wrap: HTMLElement): void {
    const btn = el('button', 'mm-track clickable', wrap);
    btn.id = 'minimap-tracking';
    btn.title = 'Track vendors and trainers';
    btn.setAttribute('aria-pressed', 'false');
    const icon = document.createElement('canvas');
    icon.width = 18; icon.height = 18;
    const ic = icon.getContext('2d');
    if (ic) {                                   // coin + spellbook: the two things tracking adds
      ic.drawImage(glyphSprite('vendor', 10), 0, 6);
      ic.drawImage(glyphSprite('trainer', 10), 7, 2);
    }
    btn.appendChild(icon);
    btn.addEventListener('click', () => toggleTracking());
    onTrackingChange((on) => btn.setAttribute('aria-pressed', on ? 'true' : 'false'));
    if (trackingOn()) btn.setAttribute('aria-pressed', 'true');
  }

  private setZoom(z: number): void {
    this.zoom = clamp(z, 0, ZOOMS.length - 1);
    this.draw();
  }

  update(dt: number, _now: number): void {
    if (!this.ctx) return;
    const p = this.game.player;
    if (p) trackCorpse(!!RT.combat?.playerDead, p.position.x, p.position.z, p.yaw);
    this.acc += dt;
    if (this.acc < 0.1) return;
    this.acc = 0;
    if (!RT.uiHidden) this.draw();
  }

  private lastZone = '';

  private draw(): void {
    const c = this.canvas, g = this.ctx;
    const size = c.width;
    const centre = size / 2;
    const player = this.game.player;
    const metres = ZOOMS[this.zoom];
    const s = size / metres;                       // px per metre
    const px = player?.position.x ?? 0, pz = player?.position.z ?? 0;

    g.clearRect(0, 0, size, size);
    g.save();
    g.beginPath(); g.arc(centre, centre, centre - 1, 0, Math.PI * 2); g.clip();

    // dark base so a player standing off the baked disc still looks intentional
    g.fillStyle = '#2b3a22';
    g.fillRect(0, 0, size, size);

    // the disc bake covers MAP_M metres square with world (0,0) at its centre; slide it so
    // the player sits at the disc centre at the current zoom.
    const half = MAP_M / 2;
    g.drawImage(
      this.bake.canvas,
      0, 0, this.bake.size, this.bake.size,
      centre + (-half - px) * s, centre + (-half - pz) * s,
      MAP_M * s, MAP_M * s,
    );

    // parchment wash + shaded rim, so the disc edge falls away like Classic's
    g.fillStyle = 'rgba(96,74,32,.10)';
    g.fillRect(0, 0, size, size);
    const vg = g.createRadialGradient(centre, centre, centre * 0.52, centre, centre, centre);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(26,16,4,.42)');
    g.fillStyle = vg;
    g.fillRect(0, 0, size, size);

    // --- sub-zone label ---
    if (player) {
      const zone = zoneName(px, pz);
      if (zone !== this.lastZone) {
        this.lastZone = zone;
        const label = byId('zone-label');
        if (label) label.textContent = zone;
      }
    }

    // --- enemies (red) & crates (gold) ---
    const dot = (wx: number, wz: number, r: number, color: string): void => {
      const dx = centre + (wx - px) * s, dy = centre + (wz - pz) * s;
      if (dx < -4 || dy < -4 || dx > size + 4 || dy > size + 4) return;
      g.fillStyle = color;
      g.beginPath(); g.arc(dx, dy, r, 0, Math.PI * 2); g.fill();
    };
    for (const m of RT.enemy?.mobs ?? []) {
      if (!m.alive) continue;
      dot(m.pos.x, m.pos.z, m.aggroed ? 2.4 : 1.8, m.aggroed ? '#ff5050' : '#c43b3b');
    }
    for (const cr of RT.loot?.crates ?? []) {
      if (!cr.taken) dot(cr.pos.x, cr.pos.z, 2, '#ffd100');
    }

    // --- Classic icons, ON TOP of the terrain, each with its own drop shadow ---
    const on = (wx: number, wz: number): [number, number] =>
      [centre + (wx - px) * s, centre + (wz - pz) * s];
    const r2 = centre * centre;
    const icon = (wx: number, wz: number, kind: GlyphKind, pxSize: number, lift: number): void => {
      const [dx, dy] = on(wx, wz);
      if ((dx - centre) ** 2 + (dy - centre) ** 2 > r2) return;
      drawGlyph(g, kind, dx, dy - lift, pxSize);
    };
    if (trackingOn()) {
      for (const sv of servicePins()) icon(sv.x, sv.z, sv.kind === 'vendor' ? 'vendor' : 'trainer', 11, 2);
    }
    for (const p of questPins()) icon(p.x, p.z, PIN_GLYPH[p.kind], 13, 3);
    // --- quest objective arrows pinned to the ring edge ---
    for (const t of objectiveTargets()) {
      const dx = t.x - px, dz = t.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < 1) continue;
      if (d * s < centre - 12) continue;                    // on the disc already → no arrow
      const ux = dx / d, uz = dz / d;
      paintRingArrow(g, centre + ux * (centre - 8), centre + uz * (centre - 8), Math.atan2(uz, ux), 0.95);
    }
    g.restore();

    // --- player arrow (white with grey outline) ---
    if (player) paintPlayerArrow(g, centre, centre, player.yaw, 12);

    // corpse marker last, floating above the arrow: while you are dead it is on the very
    // same world point, so drawing it before the arrow buries it.
    const dead = corpsePoint();
    if (dead) {
      const [dx, dy] = on(dead.x, dead.z);
      if ((dx - centre) ** 2 + (dy - centre) ** 2 <= r2 + 900) paintCorpseMarker(g, dx, dy, 15);
    }
  }
}
