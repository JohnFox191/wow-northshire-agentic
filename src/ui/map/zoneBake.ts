/**
 * The big-map paint pass (M): a dedicated hand-painted cartography bake of Northshire
 * Valley, drawn once at 2.5 px/m into a 1000 px field.
 *
 * Deliberately a SEPARATE painter from `ui/mapBake.ts`: the disc is 150 px and needs
 * high-contrast masses, the zone map is 560 px and can carry hachures, trellis rows,
 * cobble joints and shingled roofs. Both read the same `data/layout.ts`, so neither can
 * drift from where things actually are. No frame is baked here — the torn edge, compass
 * and lettering belong to the map window and are painted live by BigMap.
 */
import { ABBEY, LANDMARKS as L, RIVER_PATH, RIVER_WIDTH, ROADS, VALLEY, WATERFALL } from '../../data/layout';
import { paintParchmentBase, paintParchmentGrain, rng } from './ink';

export const ZB_M = 400;                        // metres square (VALLEY.extent)
export const ZB_PX = 1000;                      // bake resolution
export const ZB_K = ZB_PX / ZB_M;               // px per metre
export const ZB_HALF = ZB_M / 2;                // world half-extent the field covers

const C = ZB_PX / 2;
const X = (x: number): number => C + x * ZB_K;
const Y = (z: number): number => C + z * ZB_K;

/** the bowl rim as an ellipse, straight out of VALLEY.rim */
const RIM_RX = (VALLEY.rim.e - VALLEY.rim.w) / 2;
const RIM_RZ = (VALLEY.rim.s - VALLEY.rim.n) / 2;
const RIM_CX = (VALLEY.rim.e + VALLEY.rim.w) / 2;
const RIM_CZ = (VALLEY.rim.s + VALLEY.rim.n) / 2;

export interface ZoneBake { canvas: HTMLCanvasElement; size: number }

/** One tiny conifer of the pine-ridge hatch: a shaded triangle on a trunk tick. */
function pine(g: CanvasRenderingContext2D, x: number, y: number, h: number, lit: boolean): void {
  g.fillStyle = lit ? 'rgba(58,90,58,.86)' : 'rgba(28,52,36,.9)';
  g.beginPath();
  g.moveTo(x, y - h);
  g.lineTo(x + h * 0.42, y + h * 0.28);
  g.lineTo(x - h * 0.42, y + h * 0.28);
  g.closePath(); g.fill();
  g.strokeStyle = 'rgba(14,26,16,.55)';
  g.lineWidth = 0.8;
  g.beginPath(); g.moveTo(x, y + h * 0.28); g.lineTo(x, y + h * 0.52); g.stroke();
}

/** A timber-frame roof block: shadow, wall band, sunlit shingle, ridge line. */
function roof(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, ridge: 'v' | 'h'): void {
  g.fillStyle = 'rgba(26,20,12,.62)';
  g.fillRect(x - w / 2 + 3, y - h / 2 + 4, w, h);
  g.fillStyle = '#7d8590';
  g.fillRect(x - w / 2 - 2, y - h / 2 - 2, w + 4, h + 4);
  g.fillStyle = '#a3abb3';
  g.fillRect(x - w / 2, y - h / 2, w, h);
  g.strokeStyle = 'rgba(196,206,214,.75)';
  g.lineWidth = 1.6;
  g.beginPath();
  if (ridge === 'v') { g.moveTo(x, y - h / 2); g.lineTo(x, y + h / 2); } else { g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y); }
  g.stroke();
  g.strokeStyle = 'rgba(24,20,14,.75)';
  g.lineWidth = 1.4;
  g.strokeRect(x - w / 2, y - h / 2, w, h);
}

function fence(g: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, n: number): void {
  g.strokeStyle = 'rgba(104,78,44,.8)';
  g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const px = x0 + (x1 - x0) * t, py = y0 + (y1 - y0) * t;
    g.beginPath(); g.moveTo(px, py - 3.4); g.lineTo(px, py + 2.4); g.stroke();
  }
}

function hut(g: CanvasRenderingContext2D, x: number, z: number, w: number, h: number, wall: string, roofC: string): void {
  const px = X(x), py = Y(z);
  g.fillStyle = 'rgba(24,18,10,.5)';
  g.fillRect(px - w / 2 + 2, py - h / 2 + 3, w, h);
  g.fillStyle = wall;
  g.fillRect(px - w / 2, py - h / 2, w, h);
  g.fillStyle = roofC;
  g.fillRect(px - w / 2 - 1.5, py - h / 2 - 1.5, w + 3, h * 0.42);
  g.strokeStyle = 'rgba(22,16,8,.8)';
  g.lineWidth = 1.2;
  g.strokeRect(px - w / 2, py - h / 2, w, h);
}

export function bakeZoneMap(): ZoneBake {
  const c = document.createElement('canvas');
  c.width = ZB_PX; c.height = ZB_PX;
  const g = c.getContext('2d');
  if (!g) return { canvas: c, size: ZB_PX };
  const r = rng(0x5ea1);
  g.lineJoin = 'round'; g.lineCap = 'round';

  // ── 1. the parchment the valley is painted onto ──────────────────────────
  paintParchmentBase(g, ZB_PX, ZB_PX, 7);

  // ── 2. valley floor: translucent washes, so the parchment keeps breathing ─
  //     The rim is deliberately NOT a clean ellipse: a perfect ring reads as a plate, and
  //     a hand-drawn ridge wobbles, so every floor/slope/pine pass shares one wobble.
  const WOB_N = 21;
  const wobOff = Array.from({ length: WOB_N }, () => (r() * 2 - 1) * 0.085);
  const wob = (a: number): number => {
    const t = (((a / (Math.PI * 2)) % 1) + 1) % 1 * WOB_N;
    const i = Math.floor(t), f = t - i;
    const u = f * f * (3 - 2 * f);
    return 1 + wobOff[i % WOB_N] * (1 - u) + wobOff[(i + 1) % WOB_N] * u;
  };
  const rimPt = (a: number, f = 1): [number, number] => [
    RIM_CX + Math.cos(a) * RIM_RX * f * wob(a),
    RIM_CZ + Math.sin(a) * RIM_RZ * f * wob(a),
  ];
  const rimShape = (f: number): Path2D => {
    const p = new Path2D();
    for (let i = 0; i <= 112; i++) {
      const a = (i / 112) * Math.PI * 2;
      const [x, z] = rimPt(a, f);
      if (i === 0) p.moveTo(X(x), Y(z)); else p.lineTo(X(x), Y(z));
    }
    p.closePath();
    return p;
  };

  const floor = g.createRadialGradient(X(RIM_CX), Y(RIM_CZ), ZB_K * 12, X(RIM_CX), Y(RIM_CZ), ZB_K * RIM_RX);
  floor.addColorStop(0, 'rgba(158,176,88,.62)');
  floor.addColorStop(0.5, 'rgba(112,142,64,.60)');
  floor.addColorStop(1, 'rgba(64,86,42,.46)');
  g.save();
  g.clip(rimShape(1.05));
  g.fillStyle = floor;
  g.fillRect(0, 0, ZB_PX, ZB_PX);
  g.restore();

  // sunlit / shaded macro dabs: elongated, rotated, low alpha — hand-painted masses
  for (let i = 0; i < 150; i++) {
    const a = r() * Math.PI * 2;
    const rad = Math.sqrt(r()) * RIM_RX * 1.02;
    const x = X(RIM_CX + Math.cos(a) * rad), y = Y(RIM_CZ + Math.sin(a) * rad * (RIM_RZ / RIM_RX));
    const rx = ZB_K * (7 + r() * 20), ry = rx * (0.32 + r() * 0.4);
    g.save();
    g.translate(x, y); g.rotate(r() * Math.PI);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    const lit = r() > 0.46;
    rg.addColorStop(0, lit ? 'rgba(206,206,132,.24)' : 'rgba(44,66,30,.24)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.scale(1, ry / rx);
    g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  // fine grass stipple: short two-tone dabs that resolve into texture at map scale
  for (let i = 0; i < 2600; i++) {
    const a = r() * Math.PI * 2;
    const rad = Math.sqrt(r()) * RIM_RX * 1.1;
    const x = X(RIM_CX + Math.cos(a) * rad), y = Y(RIM_CZ + Math.sin(a) * rad * (RIM_RZ / RIM_RX));
    const len = 1.6 + r() * 5, tilt = -0.5 + r();
    g.strokeStyle = r() > 0.5 ? 'rgba(214,214,140,.20)' : 'rgba(38,60,26,.22)';
    g.lineWidth = 0.7 + r() * 1.5;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(tilt) * len, y - Math.sin(tilt) * len); g.stroke();
  }

  // ── 3. shaded slopes: contour bands + hachures walking the rim ───────────
  for (const [f, a0] of [[0.9, 0.13], [0.76, 0.1]] as const) {
    g.strokeStyle = `rgba(96,86,44,${a0})`;
    g.lineWidth = 1.4;
    g.stroke(rimShape(f));
  }
  for (let i = 0; i < 320; i++) {
    const a = (i / 320) * Math.PI * 2 + r() * 0.02;
    const south = a > 1.0 && a < 2.15;                       // the Goldshire pass stays open
    const depth = (south ? 8 : 24) + r() * 15;
    const [bx, bz] = rimPt(a);
    const nx = Math.cos(a) / RIM_RX, nz = Math.sin(a) / RIM_RZ;
    const nl = Math.hypot(nx, nz);
    const ux = nx / nl, uz = nz / nl;
    for (let k = 0; k < 3; k++) {
      const t = (k / 3) * depth;
      const x0 = X(bx + ux * t), y0 = Y(bz + uz * t);
      const w = ZB_K * (1.1 - k * 0.3);
      g.strokeStyle = `rgba(58,50,26,${(0.44 - k * 0.11).toFixed(2)})`;
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(x0 - uz * ZB_K * 2.4, y0 + ux * ZB_K * 2.4);
      g.lineTo(x0 + ux * ZB_K * 3.6, y0 + uz * ZB_K * 3.6);
      g.stroke();
    }
  }
  // the highland mass outside the rim
  g.save();
  const highland = new Path2D();
  highland.rect(0, 0, ZB_PX, ZB_PX);
  highland.addPath(rimShape(1.02));
  g.clip(highland, 'evenodd');
  const hi = g.createRadialGradient(X(RIM_CX), Y(RIM_CZ), ZB_K * RIM_RX * 0.95, X(RIM_CX), Y(RIM_CZ), ZB_K * RIM_RX * 1.6);
  hi.addColorStop(0, 'rgba(74,86,48,.5)');
  hi.addColorStop(1, 'rgba(46,54,30,.82)');
  g.fillStyle = hi;
  g.fillRect(0, 0, ZB_PX, ZB_PX);
  g.restore();

  // ── 4. pine ridge: conifer hatch along the walls + valley woodlots ──────
  for (let i = 0; i < 760; i++) {
    const a = r() * Math.PI * 2;
    const band = r();
    const off = (band - 0.42) * 46;                          // straddle the rim line
    const [bx, bz] = rimPt(a);
    const nx = Math.cos(a) / RIM_RX, nz = Math.sin(a) / RIM_RZ;
    const nl = Math.hypot(nx, nz);
    const x = X(bx + nx / nl * off), y = Y(bz + nz / nl * off);
    if (a > 1.05 && a < 2.1 && off > 6) continue;            // keep the south corridor lit
    pine(g, x, y, (5.2 + r() * 4.2) * (off > 0 ? 1 : 0.86), r() > 0.55);
  }
  for (const lot of [L.vineyard, L.garrickShack, L.mineEntrance, L.koboldCampB, L.wolfSpot2] as const) {
    for (let i = 0; i < 26; i++) {
      const x = X(lot.x + (r() * 2 - 1) * 26), y = Y(lot.z + (r() * 2 - 1) * 22);
      pine(g, x, y, 4.4 + r() * 3.4, r() > 0.5);
    }
  }

  // ── 5. the Northshire River: bank, water, sheen, falls, pool ────────────
  const riverPath = new Path2D();
  RIVER_PATH.forEach(([x, z], i) => {
    const px = X(x), py = Y(z);
    if (i === 0) riverPath.moveTo(px, py); else riverPath.lineTo(px, py);
  });
  g.strokeStyle = 'rgba(94,92,54,.5)'; g.lineWidth = (RIVER_WIDTH + 8) * ZB_K; g.stroke(riverPath);
  g.strokeStyle = 'rgba(26,52,64,.5)'; g.lineWidth = (RIVER_WIDTH + 2) * ZB_K; g.stroke(riverPath);
  g.strokeStyle = '#38698d'; g.lineWidth = RIVER_WIDTH * ZB_K; g.stroke(riverPath);
  g.strokeStyle = '#4a8ab4'; g.lineWidth = (RIVER_WIDTH - 3.2) * ZB_K; g.stroke(riverPath);
  g.save();
  g.strokeStyle = 'rgba(198,228,244,.3)'; g.lineWidth = 2;
  g.setLineDash([10, 22]);
  g.stroke(riverPath);
  g.setLineDash([]);
  g.restore();
  // plunge pool + falls
  g.fillStyle = 'rgba(52,86,64,.5)';
  g.beginPath(); g.ellipse(X(WATERFALL.x + 1), Y(WATERFALL.z + 7), ZB_K * 8, ZB_K * 5.5, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#4b8bb6';
  g.beginPath(); g.ellipse(X(WATERFALL.x + 1), Y(WATERFALL.z + 7), ZB_K * 6.4, ZB_K * 4.2, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(240,250,255,.8)'; g.lineWidth = 1.8;
  for (let i = -3; i <= 3; i++) {
    g.beginPath(); g.moveTo(X(WATERFALL.x) + i * 2.6, Y(WATERFALL.z) - 4); g.lineTo(X(WATERFALL.x) + i * 2.6, Y(WATERFALL.z) + 7); g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,.45)';
  g.beginPath(); g.ellipse(X(WATERFALL.x + 1), Y(WATERFALL.z + 3.5), ZB_K * 6, ZB_K * 2.2, 0, 0, Math.PI * 2); g.fill();
  // slow reach below the south bridge
  g.fillStyle = 'rgba(72,120,152,.75)';
  g.beginPath(); g.ellipse(X(12), Y(96), ZB_K * 11, ZB_K * 6, -0.4, 0, Math.PI * 2); g.fill();

  // ── 6. roads: shoulder, surface, wheel ruts, cobble joints ──────────────
  for (const road of ROADS) {
    const p = new Path2D();
    road.pts.forEach(([x, z], i) => {
      const px = X(x), py = Y(z);
      if (i === 0) p.moveTo(px, py); else p.lineTo(px, py);
    });
    g.strokeStyle = 'rgba(70,54,30,.34)'; g.lineWidth = (road.width + 3) * ZB_K; g.stroke(p);
    g.strokeStyle = road.cobble ? '#b4a98f' : '#bb9f6e'; g.lineWidth = road.width * ZB_K; g.stroke(p);
    g.strokeStyle = road.cobble ? 'rgba(228,222,204,.55)' : 'rgba(226,204,158,.45)';
    g.lineWidth = Math.max(1.5, road.width * ZB_K * 0.34); g.stroke(p);
    g.save();
    g.strokeStyle = 'rgba(84,64,36,.34)'; g.lineWidth = 1.4;
    g.setLineDash([4, 6]);
    g.stroke(p);
    g.setLineDash([]);
    g.restore();
    if (road.cobble) {                                      // jointing cut across the cobbles
      g.strokeStyle = 'rgba(96,90,76,.42)'; g.lineWidth = 1.1;
      for (let i = 0; i < road.pts.length - 1; i++) {
        const [x0, z0] = road.pts[i], [x1, z1] = road.pts[i + 1];
        const ax = X(x0), ay = Y(z0), bx = X(x1), by = Y(z1);
        const len = Math.hypot(bx - ax, by - ay);
        const ux = (bx - ax) / len, uy = (by - ay) / len;
        const half = road.width * ZB_K * 0.5;
        for (let d = 6; d < len; d += 9) {
          const px = ax + ux * d, py = ay + uy * d;
          g.beginPath();
          g.moveTo(px - uy * half, py + ux * half);
          g.lineTo(px + uy * half, py - ux * half);
          g.stroke();
        }
      }
    }
  }
  // the cobble plaza in front of the gate
  g.save();
  g.fillStyle = 'rgba(158,152,138,.92)';
  g.beginPath(); g.ellipse(X(ABBEY.plaza.x), Y(ABBEY.plaza.z), ZB_K * 13, ZB_K * 8, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(96,90,76,.5)'; g.lineWidth = 1.1;
  for (let ring = 1; ring <= 3; ring++) {
    g.beginPath();
    g.ellipse(X(ABBEY.plaza.x), Y(ABBEY.plaza.z), ZB_K * 13 * ring / 3.4, ZB_K * 8 * ring / 3.4, 0, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = 'rgba(120,112,96,.5)';
  g.stroke(new Path2D());
  g.restore();

  // ── 7. bridges over the water ───────────────────────────────────────────
  for (const b of [L.riverBridgeE, L.sRoadSouthBridge] as const) {
    const px = X(b.x), py = Y(b.z);
    const ang = b === L.riverBridgeE ? 0 : 0.55;
    g.save();
    g.translate(px, py); g.rotate(ang);
    g.fillStyle = 'rgba(26,20,12,.5)'; g.fillRect(-11, -6.5, 22, 13);
    g.fillStyle = '#8a6c40'; g.fillRect(-12, -7.5, 24, 15);
    g.strokeStyle = '#5c4526'; g.lineWidth = 1.5; g.strokeRect(-12, -7.5, 24, 15);
    g.strokeStyle = 'rgba(48,34,18,.7)'; g.lineWidth = 1.2;
    for (let i = -10; i <= 10; i += 4) { g.beginPath(); g.moveTo(i, -7.5); g.lineTo(i, 7.5); g.stroke(); }
    g.fillStyle = '#9c9b93';
    g.fillRect(-13.5, -9, 3, 18); g.fillRect(10.5, -9, 3, 18);
    g.restore();
  }

  // ── 8. Westbrook Farmstead: plowed furrows in a crop fence ──────────────
  g.save();
  g.translate(X(L.farmPlots.x), Y(L.farmPlots.z));
  g.rotate(-0.1);
  for (let i = 0; i < 5; i++) {
    const ox = -22 + i * 10;
    g.fillStyle = 'rgba(214,196,150,.55)';
    g.fillRect(ox, -16, 8, 32);
    g.fillStyle = 'rgba(126,96,56,.72)';
    g.fillRect(ox, -16, 8, 32);
    g.strokeStyle = 'rgba(80,58,30,.6)'; g.lineWidth = 1;
    for (let k = 0; k < 6; k++) {
      g.beginPath(); g.moveTo(ox + 0.8, -14 + k * 5.4); g.lineTo(ox + 7.2, -14 + k * 5.4); g.stroke();
    }
    g.strokeStyle = 'rgba(30,22,10,.6)'; g.lineWidth = 1.1; g.strokeRect(ox, -16, 8, 32);
  }
  fence(g, -26, 19, 30, 19, 9);
  g.restore();
  hut(g, L.farmPlots.x - 26, L.farmPlots.z - 22, 12, 10, '#c8b48c', '#8a5a3a');

  // ── 9. Northshire Vineyards: walled trellis rows + red barn ─────────────
  g.save();
  g.translate(X(L.vineyard.x), Y(L.vineyard.z));
  g.rotate(0.18);
  g.fillStyle = 'rgba(206,186,132,.42)';
  g.fillRect(-30, -18, 60, 38);
  g.strokeStyle = 'rgba(120,104,58,.5)'; g.lineWidth = 1.4; g.strokeRect(-30, -18, 60, 38);
  for (let i = 0; i < 6; i++) {
    const yy = -13 + i * 6;
    g.strokeStyle = '#3d6b2a'; g.lineWidth = 2.6;
    g.beginPath(); g.moveTo(-26, yy); g.lineTo(22, yy); g.stroke();
    g.strokeStyle = 'rgba(28,44,20,.6)'; g.lineWidth = 1.2;
    for (let k = -26; k <= 22; k += 7) { g.beginPath(); g.moveTo(k, yy - 2.6); g.lineTo(k, yy + 2.6); g.stroke(); }
  }
  g.restore();
  hut(g, L.vineyard.x + 17, L.vineyard.z - 15, 17, 12, '#a8503a', '#7d3826');
  hut(g, L.vineyard.x - 26, L.vineyard.z + 12, 9, 8, '#b8a37c', '#6a5138');

  // ── 10. Garrick's shack, crooked fence, one straggly tree ───────────────
  hut(g, L.garrickShack.x, L.garrickShack.z, 13, 10, '#6b5138', '#8a3232');
  fence(g, X(L.garrickShack.x - 20), Y(L.garrickShack.z + 8), X(L.garrickShack.x + 16), Y(L.garrickShack.z + 13), 8);
  pine(g, X(L.garrickShack.x + 9), Y(L.garrickShack.z - 7), 8, false);

  // ── 11. Echo Ridge Mine: scree fan, timber portal, dig marks, camps ─────
  const mine = L.mineEntrance;
  g.save();
  g.fillStyle = 'rgba(112,106,94,.8)';
  g.beginPath(); g.ellipse(X(mine.x), Y(mine.z + 9), ZB_K * 15, ZB_K * 9, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(70,64,54,.6)'; g.lineWidth = 1.3;
  for (let i = 0; i < 9; i++) {
    const a = -0.4 + i * 0.36;
    g.beginPath();
    g.moveTo(X(mine.x) + Math.cos(a) * 6, Y(mine.z + 9) + Math.sin(a) * 4);
    g.lineTo(X(mine.x) + Math.cos(a) * ZB_K * 14, Y(mine.z + 9) + Math.sin(a) * ZB_K * 8);
    g.stroke();
  }
  g.fillStyle = 'rgba(58,52,44,.95)';
  g.beginPath(); g.arc(X(mine.x), Y(mine.z), ZB_K * 6.5, Math.PI, 0); g.fill();
  g.fillRect(X(mine.x) - ZB_K * 6.5, Y(mine.z) - ZB_K, ZB_K * 13, ZB_K * 5);
  g.strokeStyle = '#7a5a33'; g.lineWidth = 2.6;
  g.beginPath(); g.arc(X(mine.x), Y(mine.z), ZB_K * 7.4, Math.PI, 0); g.stroke();
  g.beginPath();
  g.moveTo(X(mine.x) - ZB_K * 7.4, Y(mine.z) - ZB_K); g.lineTo(X(mine.x) - ZB_K * 7.4, Y(mine.z) + ZB_K * 4);
  g.moveTo(X(mine.x) + ZB_K * 7.4, Y(mine.z) - ZB_K); g.lineTo(X(mine.x) + ZB_K * 7.4, Y(mine.z) + ZB_K * 4);
  g.stroke();
  g.fillStyle = '#6b5533'; g.fillRect(X(mine.x + 12), Y(mine.z + 3), ZB_K * 5, ZB_K * 3.4);
  g.restore();
  for (const camp of [L.koboldCampA, L.koboldCampB] as const) {
    for (let i = 0; i < 3; i++) {
      const cxp = X(camp.x + Math.cos(i * 2.1) * 9), cyp = Y(camp.z + Math.sin(i * 2.1) * 8);
      g.fillStyle = 'rgba(26,20,12,.45)';
      g.beginPath(); g.arc(cxp + 2, cyp + 2, ZB_K * 3.4, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#a89062';
      g.beginPath(); g.moveTo(cxp, cyp - ZB_K * 4); g.lineTo(cxp + ZB_K * 3.4, cyp + ZB_K * 2.4); g.lineTo(cxp - ZB_K * 3.4, cyp + ZB_K * 2.4);
      g.closePath(); g.fill();
      g.strokeStyle = 'rgba(30,22,10,.6)'; g.lineWidth = 1; g.stroke();
    }
    g.fillStyle = '#d9642a';
    g.beginPath(); g.arc(X(camp.x), Y(camp.z), ZB_K * 1.9, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(60,40,20,.7)'; g.lineWidth = 1.2;
    g.beginPath(); g.arc(X(camp.x), Y(camp.z), ZB_K * 3.1, 0, Math.PI * 2); g.stroke();
  }

  // ── 12. Northshire Abbey: cruciform roofs, buttresses, tower, yard ──────
  const ax = X(ABBEY.center.x), az = Y(ABBEY.center.z);
  const naveW = ABBEY.naveWidth * ZB_K, naveL = ABBEY.naveLength * ZB_K;
  const tWidth = ABBEY.transeptWidth * ZB_K, tDepth = ABBEY.naveWidth * ZB_K * 1.5;
  roof(g, ax, az, naveW, naveL, 'v');
  roof(g, ax, az - ZB_K * 4, tWidth, tDepth, 'h');
  g.strokeStyle = 'rgba(38,34,28,.75)'; g.lineWidth = 1.6;
  for (let i = -2; i <= 2; i++) {                          // flying buttresses
    const by = az + i * (naveL / 5.2);
    g.beginPath();
    g.moveTo(ax - naveW / 2, by); g.lineTo(ax - naveW / 2 - 5, by + 3);
    g.moveTo(ax + naveW / 2, by); g.lineTo(ax + naveW / 2 + 5, by + 3);
    g.stroke();
  }
  g.fillStyle = 'rgba(30,24,14,.5)';                       // tower + gilt spire
  g.beginPath(); g.arc(X(ABBEY.tower.x) + 3, Y(ABBEY.tower.z) + 4, ZB_K * 5.4, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#8f97a1';
  g.beginPath(); g.arc(X(ABBEY.tower.x), Y(ABBEY.tower.z), ZB_K * 5.4, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#c9a13c';
  g.beginPath(); g.arc(X(ABBEY.tower.x), Y(ABBEY.tower.z), ZB_K * 3.4, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#f2e6bd';
  g.beginPath(); g.arc(X(ABBEY.tower.x) - 1.4, Y(ABBEY.tower.z) - 1.6, ZB_K * 1.3, 0, Math.PI * 2); g.fill();
  // graveyard: low wall, three crosses
  g.save();
  g.fillStyle = 'rgba(196,196,186,.5)';
  g.fillRect(X(ABBEY.graveyard.x) - ZB_K * 7, Y(ABBEY.graveyard.z) - ZB_K * 7, ZB_K * 14, ZB_K * 14);
  g.strokeStyle = 'rgba(80,78,70,.7)'; g.lineWidth = 1.4;
  g.strokeRect(X(ABBEY.graveyard.x) - ZB_K * 7, Y(ABBEY.graveyard.z) - ZB_K * 7, ZB_K * 14, ZB_K * 14);
  g.strokeStyle = '#9aa1a8'; g.lineWidth = 2.2;
  for (let i = 0; i < 3; i++) {
    const hx = X(ABBEY.graveyard.x) - ZB_K * 4 + i * ZB_K * 4, hy = Y(ABBEY.graveyard.z) - ZB_K * 3 + i * ZB_K * 3;
    g.beginPath();
    g.moveTo(hx, hy - 4); g.lineTo(hx, hy + 4);
    g.moveTo(hx - 3, hy - 1); g.lineTo(hx + 3, hy - 1);
    g.stroke();
  }
  g.restore();
  // gate posts + the post-rail across the cobble road
  g.fillStyle = '#7a5a33';
  g.fillRect(X(ABBEY.gate.x) - ZB_K * 5.4, Y(ABBEY.gate.z) - ZB_K * 1.6, ZB_K * 2.4, ZB_K * 3.4);
  g.fillRect(X(ABBEY.gate.x) + ZB_K * 3, Y(ABBEY.gate.z) - ZB_K * 1.6, ZB_K * 2.4, ZB_K * 3.4);
  g.strokeStyle = 'rgba(122,90,51,.85)'; g.lineWidth = 1.6;
  g.beginPath(); g.moveTo(X(ABBEY.gate.x) - ZB_K * 4.2, Y(ABBEY.gate.z)); g.lineTo(X(ABBEY.gate.x) + ZB_K * 4.2, Y(ABBEY.gate.z)); g.stroke();
  // vendor wagons W of the courtyard
  for (let i = 0; i < 4; i++) {
    const wy = L.vendorsW.z + i * 5 - 4;
    hut(g, L.vendorsW.x, wy, 9, 6, '#c9b48a', '#4d6b8a');
    g.fillStyle = '#5c4526';
    g.beginPath(); g.arc(X(L.vendorsW.x) + 3, Y(wy) + 3, ZB_K * 1.2, 0, Math.PI * 2); g.fill();
  }
  hut(g, L.llanePorch.x, L.llanePorch.z, 8, 6, '#b9a886', '#8e3a3a');
  hut(g, L.millyWagon.x, L.millyWagon.z, 10, 7, '#c3ad81', '#5f7a4a');
  hut(g, L.eagan.x, L.eagan.z, 8, 6, '#a89272', '#6b5138');
  // traveler's bench on the south road
  g.strokeStyle = '#7a5a33'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(X(L.falkhaan.x) - 5, Y(L.falkhaan.z)); g.lineTo(X(L.falkhaan.x) + 5, Y(L.falkhaan.z)); g.stroke();

  // ── 13. Eastvale blockade + The South Gate + road marker ───────────────
  g.save();
  g.strokeStyle = '#6b5138'; g.lineWidth = 4.6; g.lineCap = 'butt';
  for (let i = -1; i <= 1; i++) {
    g.beginPath();
    g.moveTo(X(L.eastBlockade.x - 7), Y(L.eastBlockade.z + i * 5 - 2));
    g.lineTo(X(L.eastBlockade.x + 7), Y(L.eastBlockade.z + i * 5 + 2));
    g.stroke();
  }
  g.strokeStyle = 'rgba(30,22,10,.6)'; g.lineWidth = 1.2;
  g.beginPath(); g.moveTo(X(L.eastBlockade.x), Y(L.eastBlockade.z - 6)); g.lineTo(X(L.eastBlockade.x), Y(L.eastBlockade.z - 13)); g.stroke();
  g.fillStyle = '#8a3232';
  g.fillRect(X(L.eastBlockade.x), Y(L.eastBlockade.z - 13), 6, 4);
  g.restore();
  const sg = L.southGate;
  for (const side of [-1, 1]) {                            // gate towers + Stormwind banners
    const tx = X(sg.x + side * 5.6), ty = Y(sg.z);
    g.fillStyle = 'rgba(24,18,10,.5)'; g.fillRect(tx - 4 + 2, ty - 9 + 3, 9, 18);
    g.fillStyle = '#8e8878'; g.fillRect(tx - 4, ty - 9, 9, 18);
    g.strokeStyle = 'rgba(24,20,14,.8)'; g.lineWidth = 1.3; g.strokeRect(tx - 4, ty - 9, 9, 18);
    g.fillStyle = '#2f4e9c'; g.fillRect(tx - 2.6, ty - 7, 5.4, 11);
    g.fillStyle = '#c9a13c'; g.fillRect(tx - 2.6, ty - 1.4, 5.4, 1.8);
    g.fillStyle = '#6b5138'; g.fillRect(tx - 4.6, ty - 12, 10, 3.4);
  }
  g.strokeStyle = 'rgba(180,170,150,.6)'; g.lineWidth = 1.6;   // the road out to Goldshire
  g.beginPath(); g.moveTo(X(sg.x), Y(sg.z + 11)); g.lineTo(X(sg.x), Y(sg.z + 26)); g.stroke();
  g.fillStyle = '#8e959f';                                 // Westbrook road marker stone
  g.beginPath(); g.arc(X(L.wRoad.x), Y(L.wRoad.z), ZB_K * 2.4, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(40,38,34,.7)'; g.lineWidth = 1.2; g.stroke();

  // ── 14. age it: grain, foxing, edge burn ───────────────────────────────
  paintParchmentGrain(g, ZB_PX, ZB_PX, 41);
  return { canvas: c, size: ZB_PX };
}
