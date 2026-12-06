/**
 * Pre-baked valley painter for the MINIMAP disc (the big map has its own dedicated
 * cartography pass in ui/map/zoneBake.ts, because a 150 px disc and a 560 px zone map
 * need different levels of detail).
 *
 * Everything comes from data/layout.ts so the disc can never drift from where things are.
 * Baked once at 2 px = 1 m — 2 px/m because Classic's closest disc zoom shows 60 m across
 * 150 px, i.e. 2.5 px per metre, and a 1 px/m field turns to mush when scaled past 1.
 */
import { ABBEY, LANDMARKS, RIVER_PATH, RIVER_WIDTH, ROADS, WATERFALL } from '../data/layout';
import { rng } from './map/ink';

export const MAP_SCALE = 2;         // px per metre in the baked canvas
export const MAP_M = 400;           // baked canvas covers 400 m square
export const MAP_PX = MAP_M * MAP_SCALE;
const OX = MAP_PX / 2, OZ = MAP_PX / 2;   // world (0,0) lands at canvas centre
const K = MAP_SCALE;

export interface MapBake { canvas: HTMLCanvasElement; size: number }

/** polyline → Path2D in baked-canvas pixels */
function pathOf(pts: ReadonlyArray<readonly [number, number]>): Path2D {
  const p = new Path2D();
  pts.forEach(([x, z], i) => {
    const px = OX + x * K, py = OZ + z * K;
    if (i === 0) p.moveTo(px, py); else p.lineTo(px, py);
  });
  return p;
}

export function bakeValleyMap(): MapBake {
  const c = document.createElement('canvas');
  c.width = MAP_PX; c.height = MAP_PX;
  const g = c.getContext('2d');
  if (!g) return { canvas: c, size: MAP_PX };
  g.lineJoin = 'round'; g.lineCap = 'round';
  const rnd = rng(0x1337);

  // --- meadow base: warm sunlit yellow-green core fading to cool shaded edge ---
  const grad = g.createRadialGradient(OX, OZ, 20 * K, OX, OZ, 230 * K);
  grad.addColorStop(0, '#6f9243');
  grad.addColorStop(0.55, '#4f7d31');
  grad.addColorStop(1, '#293b1c');
  g.fillStyle = grad;
  g.fillRect(0, 0, MAP_PX, MAP_PX);

  // macro brushstrokes: sunlit meadows + shaded thickets, elongated so the disc reads as
  // painted terrain rather than a flat fill once it is scaled down to 150 px.
  for (let i = 0; i < 150; i++) {
    const x = OX + (rnd() * 2 - 1) * 195 * K, y = OZ + (rnd() * 2 - 1) * 185 * K;
    const rx = (16 + rnd() * 30) * K, ry = rx * (0.34 + rnd() * 0.4);
    g.save();
    g.translate(x, y); g.rotate(rnd() * Math.PI);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    const lit = rnd() > 0.46;
    rg.addColorStop(0, lit ? 'rgba(168,186,92,.34)' : 'rgba(28,49,18,.34)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.scale(1, ry / rx);
    g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill();
    g.restore();
  }

  // fine mottle: short two-tone dabs (not blobs) — hand-painted grass that stays crisp when
  // the closest disc zoom scales the field up past 1 px/m.
  for (let i = 0; i < 3800; i++) {
    const x = rnd() * MAP_PX, y = rnd() * MAP_PX;
    const len = (1.4 + rnd() * 3.6) * K, tilt = -0.6 + rnd() * 1.2;
    g.strokeStyle = rnd() > 0.5 ? 'rgba(176,194,102,.34)' : 'rgba(30,49,20,.36)';
    g.lineWidth = (0.7 + rnd() * 1.3) * K;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(tilt) * len, y - Math.sin(tilt) * len); g.stroke();
  }

  // --- pine ridge walls (north / west / east), with the south road corridor left open ---
  for (let i = 0; i < 520; i++) {
    const ang = rnd() * Math.PI * 2;
    const rad = (148 + rnd() * 46) * K;
    const x = OX + Math.cos(ang) * rad, y = OZ + Math.sin(ang) * rad * 0.95;
    if (ang > 0.35 && ang < 2.4 && rad > 150 * K) continue;
    const h = (5 + rnd() * 6.5) * K * 0.6;
    g.fillStyle = rnd() > 0.5 ? 'rgba(38,72,48,.9)' : 'rgba(24,50,34,.92)';
    g.beginPath();
    g.moveTo(x, y - h); g.lineTo(x + h * 0.44, y + h * 0.3); g.lineTo(x - h * 0.44, y + h * 0.3);
    g.closePath(); g.fill();
  }

  // --- Northshire River: bank, water, sheen, falls ---
  const river = pathOf(RIVER_PATH);
  g.strokeStyle = 'rgba(88,90,50,.55)'; g.lineWidth = (RIVER_WIDTH + 7) * K; g.stroke(river);
  g.strokeStyle = 'rgba(48,82,60,.6)'; g.lineWidth = (RIVER_WIDTH + 2.5) * K; g.stroke(river);
  g.strokeStyle = '#3c6f93'; g.lineWidth = RIVER_WIDTH * K; g.stroke(river);
  g.strokeStyle = '#5193be'; g.lineWidth = (RIVER_WIDTH - 3.4) * K; g.stroke(river);
  g.save();
  g.strokeStyle = 'rgba(222,240,250,.45)'; g.lineWidth = 1.6 * K;
  g.setLineDash([5 * K, 11 * K]);
  g.stroke(river);
  g.restore();
  g.fillStyle = '#4b8bb6';
  g.beginPath(); g.ellipse(OX + WATERFALL.x * K, OZ + (WATERFALL.z + 6) * K, 6 * K, 4 * K, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(245,252,255,.8)'; g.lineWidth = 1.4 * K;
  for (let i = -2; i <= 2; i++) {
    g.beginPath();
    g.moveTo(OX + WATERFALL.x * K + i * 1.6 * K, OZ + WATERFALL.z * K - 2 * K);
    g.lineTo(OX + WATERFALL.x * K + i * 1.6 * K, OZ + WATERFALL.z * K + 4 * K);
    g.stroke();
  }

  // --- roads: dark shoulder, sunlit surface, cobble joints on the cobbled ones ---
  for (const road of ROADS) {
    const p = pathOf(road.pts);
    g.strokeStyle = 'rgba(58,44,24,.4)'; g.lineWidth = (road.width + 3) * K; g.stroke(p);
    g.strokeStyle = road.cobble ? '#b4a98f' : '#bb9f6e'; g.lineWidth = road.width * K; g.stroke(p);
    g.strokeStyle = road.cobble ? 'rgba(230,224,206,.5)' : 'rgba(228,206,158,.42)';
    g.lineWidth = Math.max(1, road.width * K * 0.3); g.stroke(p);
    if (road.cobble) {
      g.strokeStyle = 'rgba(96,90,76,.4)'; g.lineWidth = 1 * K;
      g.save(); g.setLineDash([1.6 * K, 4 * K]); g.stroke(p); g.restore();
    }
  }

  // --- bridges ---
  g.fillStyle = '#9a968c';
  for (const b of [LANDMARKS.riverBridgeE, LANDMARKS.sRoadSouthBridge] as const) {
    g.fillRect(OX + b.x * K - 5 * K, OZ + b.z * K - 3 * K, 10 * K, 6 * K);
  }

  // --- farm plots SW: plowed furrows ---
  for (let i = 0; i < 5; i++) {
    const x = OX + LANDMARKS.farmPlots.x * K - 10 * K + i * 9 * K;
    const y = OZ + LANDMARKS.farmPlots.z * K - 12 * K;
    g.fillStyle = 'rgba(101,84,50,.62)';
    g.fillRect(x, y, 7 * K, 22 * K);
    g.strokeStyle = 'rgba(52,38,18,.7)'; g.lineWidth = 1 * K;
    g.strokeRect(x, y, 7 * K, 22 * K);
    g.strokeStyle = 'rgba(150,126,80,.5)';
    for (let k = 0; k < 4; k++) {
      g.beginPath(); g.moveTo(x + 1 * K, y + (3 + k * 5) * K); g.lineTo(x + 6 * K, y + (3 + k * 5) * K); g.stroke();
    }
  }

  // --- vineyards SE: trellis rows + red barn ---
  const vy = LANDMARKS.vineyard;
  g.save();
  g.translate(OX + vy.x * K, OZ + vy.z * K);
  g.rotate(0.18);
  g.fillStyle = 'rgba(224,208,170,.35)';
  g.fillRect(-20 * K, -12 * K, 40 * K, 26 * K);
  g.strokeStyle = '#3f6b2c'; g.lineWidth = 2.4 * K * 0.7;
  for (let i = 0; i < 6; i++) {
    g.beginPath(); g.moveTo(-18 * K, (-9 + i * 4.4) * K); g.lineTo(18 * K, (-9 + i * 4.4) * K); g.stroke();
  }
  g.fillStyle = '#a8503a'; g.fillRect(14 * K, -16 * K, 9 * K, 8 * K);
  g.fillStyle = '#7d3826'; g.fillRect(14 * K, -16 * K, 9 * K, 2.4 * K);
  g.restore();

  // --- Garrick's shack ---
  const gs = LANDMARKS.garrickShack;
  g.fillStyle = '#6b5138'; g.fillRect(OX + gs.x * K - 4 * K, OZ + gs.z * K - 3 * K, 8 * K, 6 * K);
  g.fillStyle = '#a83232'; g.fillRect(OX + gs.x * K - 4 * K, OZ + gs.z * K - 3 * K, 8 * K, 2 * K);

  // --- Echo Ridge Mine: scree, rock cut, timbered portal, kobold camps ---
  const mine = LANDMARKS.mineEntrance;
  g.fillStyle = 'rgba(110,104,92,.8)';
  g.beginPath(); g.arc(OX + mine.x * K, OZ + (mine.z + 6) * K, 12 * K, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(70,66,60,.95)';
  g.beginPath(); g.arc(OX + mine.x * K, OZ + mine.z * K, 7 * K, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2a2622';
  g.beginPath(); g.arc(OX + mine.x * K, OZ + mine.z * K, 5.5 * K, Math.PI, 0); g.fill();
  g.fillRect(OX + mine.x * K - 5.5 * K, OZ + mine.z * K - 1 * K, 11 * K, 5 * K);
  g.strokeStyle = '#7a5a33'; g.lineWidth = 2 * K;
  g.strokeRect(OX + mine.x * K - 6.5 * K, OZ + mine.z * K - 2 * K, 13 * K, 7 * K);
  for (const camp of [LANDMARKS.koboldCampA, LANDMARKS.koboldCampB] as const) {
    for (let i = 0; i < 3; i++) {
      g.fillStyle = 'rgba(160,140,90,.8)';
      g.beginPath();
      g.arc(OX + (camp.x + Math.cos(i * 2.1) * 7) * K, OZ + (camp.z + Math.sin(i * 2.1) * 6) * K, 2.6 * K, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#d9642a';
    g.beginPath(); g.arc(OX + camp.x * K, OZ + camp.z * K, 1.8 * K, 0, Math.PI * 2); g.fill();
  }

  // --- Abbey: cruciform footprint + tower + cobble plaza + graveyard ---
  const cx = OX + ABBEY.center.x * K, cz = OZ + ABBEY.center.z * K;
  const naveW = ABBEY.naveWidth * K, naveL = ABBEY.naveLength * K;
  g.fillStyle = 'rgba(24,18,10,.5)';
  g.fillRect(cx - naveW / 2 + 2 * K, cz - naveL / 2 + 3 * K, naveW, naveL);
  g.fillStyle = '#8e959f';
  g.fillRect(cx - naveW / 2 - 1.4 * K, cz - naveL / 2 - 1.4 * K, naveW + 2.8 * K, naveL + 2.8 * K);
  g.fillRect(cx - ABBEY.transeptWidth * K / 2, cz - 7 * K, ABBEY.transeptWidth * K, 14 * K);
  g.fillStyle = '#a8503a';                                  // sunlit roof + ridge
  g.fillRect(cx - naveW / 2, cz - naveL / 2, naveW, naveL);
  g.fillRect(cx - ABBEY.transeptWidth * K / 2 + 1.4 * K, cz - 5.6 * K, ABBEY.transeptWidth * K - 2.8 * K, 11.2 * K);
  g.strokeStyle = 'rgba(226,232,238,.6)'; g.lineWidth = 1.2 * K;
  g.beginPath(); g.moveTo(cx, cz - naveL / 2); g.lineTo(cx, cz + naveL / 2); g.stroke();
  g.fillStyle = '#c9a13c';                                  // gilt tower
  g.beginPath(); g.arc(OX + ABBEY.tower.x * K, OZ + ABBEY.tower.z * K, 4.4 * K, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(30,22,10,.8)'; g.lineWidth = 1 * K; g.stroke();
  // cobble plaza + gate posts
  g.fillStyle = 'rgba(158,152,138,.92)';
  g.beginPath(); g.ellipse(OX + ABBEY.plaza.x * K, OZ + ABBEY.plaza.z * K, 12 * K, 7 * K, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(96,90,76,.5)';
  g.beginPath(); g.ellipse(OX + ABBEY.plaza.x * K, OZ + ABBEY.plaza.z * K, 7 * K, 4 * K, 0, 0, Math.PI * 2); g.stroke();
  g.fillStyle = '#7a5a33';
  g.fillRect(OX + ABBEY.gate.x * K - 5 * K, OZ + ABBEY.gate.z * K - 1 * K, 2.4 * K, 2.4 * K);
  g.fillRect(OX + ABBEY.gate.x * K + 3 * K, OZ + ABBEY.gate.z * K - 1 * K, 2.4 * K, 2.4 * K);
  // vendor wagons W of the courtyard
  for (let i = 0; i < 4; i++) {
    g.fillStyle = '#e0d5ae';
    g.fillRect(OX + LANDMARKS.vendorsW.x * K - 5 * K, OZ + (LANDMARKS.vendorsW.z - 4 + i * 3.4) * K, 4 * K, 2.4 * K);
    g.fillStyle = '#4d6b8a';
    g.fillRect(OX + LANDMARKS.vendorsW.x * K - 5 * K, OZ + (LANDMARKS.vendorsW.z - 4 + i * 3.4) * K, 4 * K, 0.9 * K);
  }
  // graveyard
  g.fillStyle = '#9aa1a8';
  g.fillRect(OX + ABBEY.graveyard.x * K - 4 * K, OZ + ABBEY.graveyard.z * K - 4 * K, 9 * K, 9 * K);
  g.strokeStyle = '#5b6060'; g.lineWidth = 1.2 * K;
  for (let i = 0; i < 3; i++) {
    const hx = OX + (ABBEY.graveyard.x - 2.4 + i * 3) * K, hy = OZ + (ABBEY.graveyard.z - 1.5 + i * 2) * K;
    g.beginPath();
    g.moveTo(hx, hy - 2 * K); g.lineTo(hx, hy + 2 * K);
    g.moveTo(hx - 1.3 * K, hy - 0.8 * K); g.lineTo(hx + 1.3 * K, hy - 0.8 * K);
    g.stroke();
  }

  // --- south pass gate + the road out to Goldshire ---
  const sg = LANDMARKS.southGate;
  for (const side of [-1, 1]) {
    g.fillStyle = '#8e8878';
    g.fillRect(OX + (sg.x + side * 5.6) * K - 2 * K, OZ + sg.z * K - 4.5 * K, 4 * K, 9 * K);
    g.fillStyle = '#2f4e9c';
    g.fillRect(OX + (sg.x + side * 5.6) * K - 1.3 * K, OZ + sg.z * K - 3 * K, 2.6 * K, 6 * K);
    g.fillStyle = '#c9a13c';
    g.fillRect(OX + (sg.x + side * 5.6) * K - 1.3 * K, OZ + sg.z * K - 0.6 * K, 2.6 * K, 1.1 * K);
  }

  // --- Eastvale blockade + the Westbrook road marker ---
  g.strokeStyle = '#6b5138'; g.lineWidth = 2.4 * K;
  for (let i = -1; i <= 1; i++) {
    g.beginPath();
    g.moveTo(OX + (LANDMARKS.eastBlockade.x - 6) * K, OZ + (LANDMARKS.eastBlockade.z + i * 3.4) * K);
    g.lineTo(OX + (LANDMARKS.eastBlockade.x + 6) * K, OZ + (LANDMARKS.eastBlockade.z + i * 3.4 + 1.2) * K);
    g.stroke();
  }
  g.fillStyle = '#8e959f';
  g.beginPath(); g.arc(OX + LANDMARKS.wRoad.x * K, OZ + LANDMARKS.wRoad.z * K, 2.4 * K, 0, Math.PI * 2); g.fill();

  return { canvas: c, size: MAP_PX };
}
