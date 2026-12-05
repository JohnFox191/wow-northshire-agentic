import type { Game, System } from '../state/types';
import { ABBEY, OBJECTIVE_POINTS, LANDMARKS } from '../data/layout';
import { RT, byId, clamp, dist2D, el } from './Runtime';
import { bakeValleyMap, mapPx, type MapBake } from './mapBake';

/** zoom presets in metres of ground across the disc (Classic-style 3 levels) */
const ZOOMS = [150, 96, 60];

/** named sub-areas of the valley: [label, x, z, radius] (data/layout coords) */
const ZONES: [string, number, number, number][] = (() => {
  const L = LANDMARKS;
  return [
    ['Northshire Abbey', ABBEY.center.x, ABBEY.center.z - 4, 26],
    ['The Abbey Courtyard', ABBEY.plaza.x, ABBEY.plaza.z, 17],
    ['Echo Ridge', L.mineEntrance.x, L.mineEntrance.z, 34],
    ['Northshire Vineyards', L.vineyard.x, L.vineyard.z, 34],
    ["Garrick's Shack", L.garrickShack.x, L.garrickShack.z, 15],
    ['The Northshire River', 0, 4, 13],
    ['Westbrook Farmstead', L.farmPlots.x, L.farmPlots.z, 24],
    ['The Eastvale Border', L.eastBlockade.x, L.eastBlockade.z, 20],
    ['The South Gate', L.southGate.x, L.southGate.z, 20],
  ];
})();

export interface ObjectiveTarget { x: number; z: number; label: string }

/** Resolves active quest objectives to world points for the map arrows. */
export function objectiveTargets(): ObjectiveTarget[] {
  const out: ObjectiveTarget[] = [];
  const seen = new Set<string>();
  const push = (x: number, z: number, label: string): void => {
    const k = `${Math.round(x)},${Math.round(z)}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ x, z, label });
  };
  const quests = RT.quests;
  if (!quests) return out;
  for (const t of quests.activeList()) {
    const def = quests.def(t.internal);
    if (!def) continue;
    for (const o of def.objectives) {
      if (o.counter.startsWith('kill:kobold_vermin')) push(OBJECTIVE_POINTS.koboldVermin.x, OBJECTIVE_POINTS.koboldVermin.z, def.title);
      else if (o.counter.startsWith('kill:kobold_worker') || o.counter.startsWith('kill:kobold_laborer')) push(OBJECTIVE_POINTS.echoRidge.x, OBJECTIVE_POINTS.echoRidge.z, def.title);
      else if (o.counter.startsWith('loot:tough_wolf_meat')) push(OBJECTIVE_POINTS.wolves.x, OBJECTIVE_POINTS.wolves.z, def.title);
      else if (o.counter.startsWith('loot:red_burlap_bandana')) push(OBJECTIVE_POINTS.defias.x, OBJECTIVE_POINTS.defias.z, def.title);
      else if (o.counter.startsWith('loot:garricks_head')) push(OBJECTIVE_POINTS.garrick.x, OBJECTIVE_POINTS.garrick.z, def.title);
      else if (o.counter.startsWith('loot:millys_harvest')) push(OBJECTIVE_POINTS.vineyardCrates.x, OBJECTIVE_POINTS.vineyardCrates.z, def.title);
      else if (o.counter.startsWith('deliver:')) { const n = RT.npc?.byId('neals'); if (n) push(n.pos.x, n.pos.z, def.title); }
      else if (o.counter.startsWith('travel:south_gate')) push(LANDMARKS.southGate.x, LANDMARKS.southGate.z, def.title);
      else if (o.counter.startsWith('interact:')) {
        const id = o.counter.split(':')[1];
        const n = RT.npc?.byId(id);
        if (n) push(n.pos.x, n.pos.z, def.title);
      }
    }
  }
  return out;
}

let baked: MapBake | null = null;
export function valleyBake(): MapBake {
  if (!baked) baked = bakeValleyMap();
  return baked;
}

/**
 * Minimap — 150 px parchment disc (plan §8): pre-baked valley paint, gold filigree ring,
 * N compass, lowercase-lead "Elwynn forest" banner, working +/- zoom, white player arrow,
 * enemy dots, quest-objective arrows pinned to the ring edge. Redrawn at 10 Hz.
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
      plus.addEventListener('click', () => this.setZoom(this.zoom - 1));
      const minus = el('button', 'mm-zoom mm-zoom-out clickable', wrap, '−');
      minus.id = 'minimap-zoom-out';
      minus.title = 'Zoom out';
      minus.addEventListener('click', () => this.setZoom(this.zoom + 1));
      const n = el('div', 'mm-compass', wrap, 'N');
      n.id = 'minimap-n';
      const zone = byId('zone-label');
      if (zone && !zone.textContent) zone.textContent = 'Elwynn forest';
    }
  }

  private setZoom(z: number): void {
    this.zoom = clamp(z, 0, ZOOMS.length - 1);
    this.draw();
  }

  update(dt: number, _now: number): void {
    if (!this.ctx) return;
    this.acc += dt;
    if (this.acc < 0.1) return;
    this.acc = 0;
    if (!RT.uiHidden) this.draw();
  }

  /** Classic shows the most specific area you are standing in, lowercase-lead style. */
  private zoneName(x: number, z: number): string {
    let best = 'Elwynn forest', bd = 30;
    for (const [name, px, pz, r] of ZONES) {
      const d = dist2D(x, z, px, pz);
      if (d < r && d < bd) { bd = d; best = name; }
    }
    return best;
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

    // baked canvas is 1 px = 1 m with world (0,0) at its centre; slide it so the player
    // sits at the disc centre at the current zoom scale.
    const [ox, oz] = mapPx(0, 0);
    g.drawImage(
      this.bake.canvas,
      0, 0, this.bake.size, this.bake.size,
      centre - (ox + px) * s, centre - (oz + pz) * s,
      this.bake.size * s, this.bake.size * s,
    );

    // parchment grain + vignette
    g.fillStyle = 'rgba(90,70,30,.10)';
    g.fillRect(0, 0, size, size);

    // --- sub-zone label ---
    if (player) {
      const zone = this.zoneName(px, pz);
      if (zone !== this.lastZone) {
        this.lastZone = zone;
        const label = byId('zone-label');
        if (label) label.textContent = zone;
      }
    }

    // --- enemies (red) & crates (gold) & quest-givers ---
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
    for (const mk of RT.quests?.markerList() ?? []) {
      const n = RT.npc?.byId(mk.npcId);
      if (n) dot(n.pos.x, n.pos.z, 2.6, mk.kind === 'offer' ? '#ffe23c' : '#d8d8d8');
    }

    // --- quest objective arrows pinned to the ring edge ---
    for (const t of objectiveTargets()) {
      const dx = t.x - px, dz = t.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < 1) continue;
      const ux = dx / d, uz = dz / d;
      const r0 = centre - 9;
      const ax = centre + ux * r0, ay = centre + uz * r0;
      g.save();
      g.translate(ax, ay);
      g.rotate(Math.atan2(uz, ux));
      g.fillStyle = '#8fc4e8';
      g.strokeStyle = '#c9a13c';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(4, 0); g.lineTo(-4, -4.4); g.lineTo(-4, 4.4); g.closePath();
      g.fill(); g.stroke();
      g.restore();
    }
    g.restore();

    // --- player arrow (white with grey outline) ---
    if (player) {
      const yaw = player.yaw;
      const dx = Math.sin(yaw), dz = Math.cos(yaw);
      g.save();
      g.translate(centre, centre);
      g.rotate(Math.atan2(dx, -dz));
      g.fillStyle = '#ffffff';
      g.strokeStyle = '#3a3a3a';
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(0, -6.5); g.lineTo(4.6, 5.4); g.lineTo(0, 3.1); g.lineTo(-4.6, 5.4);
      g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
  }
}
