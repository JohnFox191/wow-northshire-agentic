/**
 * ProceduralTextures — every pixel in the world is painted here on 2D canvases.
 * Zero external assets: the game can never have a broken texture link, and it boots fast
 * under headless SwiftShader. Art direction (lore §7): chunky hand-painted blotches and
 * strokes, bound colours from palette.ts, absolutely no photographic noise.
 */
import * as THREE from 'three';
import { PAL } from '../data/palette';

// ---------------------------------------------------------------- seeding / noise

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** seamless value noise, period = wrap (tileable — used for every painter) */
export function cnoise(x: number, y: number, wrap: number, seed = 1): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const h = (ix: number, iy: number) => {
    const wx = ((ix % wrap) + wrap) % wrap;
    const wy = ((iy % wrap) + wrap) % wrap;
    let n = Math.imul(wx + seed, 0x27d4eb2d);
    n = Math.imul(n ^ (n >>> 15), 0x165667b1);
    n = Math.imul(n ^ wy, 0x9e3779b1);
    n = n ^ (n >>> 13);
    return (n >>> 0) / 4294967295;
  };
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

/** fractal brownian motion of cnoise, returns 0..1 */
export function cfbm(x: number, y: number, wrap: number, oct = 3, seed = 1): number {
  let s = 0, amp = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += cnoise(x * f, y * f, wrap * f, seed + i * 37) * amp; amp *= 0.5; f *= 2; }
  return s / (1 - amp);
}

// ---------------------------------------------------------------- canvas helpers

export interface C2 { c: CanvasRenderingContext2D; w: number; h: number; canvas: HTMLCanvasElement }

export function makeCanvas(w: number, h: number = w): C2 {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  return { c, w, h, canvas: cv };
}

export function css(hex: number): string {
  return '#' + hex.toString(16).padStart(6, '0');
}

export function mixHex(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}

/** paint hex with alpha */
export function rgba(hex: number, a: number): string {
  return `rgba(${(hex >> 16) & 255},${(hex >> 8) & 255},${hex & 255},${a})`;
}

/** soft-edged blob that wraps around the tile edges (keeps tiling seamless) */
export function blob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, color);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  for (const [ox, oy] of OFFS) ctx.fillRect(x - r + ox, y - r + oy, r * 2, r * 2);
}
const OFFS: ReadonlyArray<readonly [number, number]> = [[0, 0]];

/** same but wraps: draws the blob 9 times so a blob at the edge appears on both sides */
export function blobWrap(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, w: number, h: number): void {
  for (let ix = -1; ix <= 1; ix++) for (let iy = -1; iy <= 1; iy++) {
    const px = x + ix * w, py = y + iy * h;
    if (px + r < 0 || px - r > w || py + r < 0 || py - h > h) continue;
    blob(ctx, px, py, r, color);
  }
}

/** rough hand-drawn short stroke */
export function stroke(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number, w: number, color: string): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
  ctx.stroke();
}

export function toTex(cv: HTMLCanvasElement, opts: { srgb?: boolean; aniso?: number } = {}): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = opts.srgb === false ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  t.anisotropy = opts.aniso ?? 1; // 1 under SwiftShader anyway
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- terrain splat atlas
// One RGBA atlas; each RGBA channel holds one ground material. The terrain shader
// samples it ONCE at a coarse "splat" UV (atlas-local) and once at a fine per-channel
// UV, then weights by the channel mask. That is 2 texture fetches for 4 blendable
// surfaces — the cheapest possible way to get a painted-multitexture Elwynn floor
// on a software rasteriser.

export const ATLAS_TILES = [
  'grassSun', 'grassShade', 'dirtRoad', 'cobble',
  'limestone', 'rock', 'bark', 'pineNeedle',
  'leaf', 'water', 'plaster', 'moss', 'hay', 'soil',
] as const;
export type AtlasTile = (typeof ATLAS_TILES)[number];
export const TILE_IDX: Record<AtlasTile, number> = {
  grassSun: 0, grassShade: 1, dirtRoad: 2, cobble: 3,
  limestone: 4, rock: 5, bark: 6, pineNeedle: 7,
  leaf: 8, water: 9, plaster: 10, moss: 11, hay: 12, soil: 13,
};
const ATLAS_COLS = 4;
const TILE_PX = 128;
export const ATLAS_UV_SCALE = 1.8; // metres of world space per atlas tile repeat

const painters: Record<AtlasTile, (k: C2) => void> = {
  grassSun(k) {
    const { c: x, w, h } = k; const R = mulberry32(11);
    x.fillStyle = css(PAL.grassBase); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 22, rgba(PAL.grassSun, 0.5), w, h);
    for (let i = 0; i < 10; i++) blobWrap(x, R() * w, R() * h, 10 + R() * 20, rgba(PAL.grassShadow, 0.42), w, h);
    x.lineCap = 'round';
    for (let i = 0; i < 420; i++) { // blade strokes
      const px = R() * w, py = R() * h, a = -Math.PI / 2 + (R() - 0.5) * 0.9;
      stroke(x, px, py, 3 + R() * 5, a, 1.3, R() < 0.5 ? rgba(PAL.canopySun, 0.42) : rgba(PAL.grassShadow, 0.4));
    }
    for (let i = 0; i < 26; i++) blobWrap(x, R() * w, R() * h, 1.6, rgba(PAL.stormwindGold, 0.5), w, h); // buttercups
    for (let i = 0; i < 18; i++) blobWrap(x, R() * w, R() * h, 1.4, rgba(0xffffff, 0.45), w, h); // daisies
  },
  grassShade(k) {
    const { c: x, w, h } = k; const R = mulberry32(23);
    x.fillStyle = css(PAL.oliveDeep); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) blobWrap(x, R() * w, R() * h, 9 + R() * 24, rgba(PAL.grassShadow, 0.55), w, h);
    for (let i = 0; i < 12; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 16, rgba(PAL.grassBase, 0.34), w, h);
    for (let i = 0; i < 380; i++) {
      const px = R() * w, py = R() * h;
      stroke(x, px, py, 4 + R() * 5, -Math.PI / 2 + (R() - 0.5) * 1.0, 1.3, R() < 0.35 ? rgba(PAL.canopy, 0.4) : rgba(0x1c2a13, 0.5));
    }
  },
  dirtRoad(k) {
    const { c: x, w, h } = k; const R = mulberry32(31);
    x.fillStyle = css(PAL.dirt); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) blobWrap(x, R() * w, R() * h, 10 + R() * 26, rgba(PAL.soil, 0.45), w, h);
    for (let i = 0; i < 12; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 18, rgba(PAL.stoneMid, 0.3), w, h);
    for (let i = 0; i < 60; i++) { // wheel ruts: long horizontal-ish smears
      const py = R() * h;
      stroke(x, R() * w, py, 14 + R() * 40, (R() - 0.5) * 0.25, 2 + R() * 3, rgba(PAL.mapBrown, 0.22));
    }
    for (let i = 0; i < 120; i++) { // pebbles
      const px = R() * w, py = R() * h, r = 1 + R() * 2.6;
      x.fillStyle = rgba(R() < 0.5 ? PAL.stoneLight : PAL.stoneShadow, 0.55);
      x.beginPath(); x.arc(px, py, r, 0, 7); x.fill();
    }
    for (let i = 0; i < 90; i++) stroke(x, R() * w, R() * h, 3 + R() * 4, R() * 3.14, 1.1, rgba(PAL.grassShadow, 0.3));
  },
  cobble(k) {
    const { c: x, w, h } = k; const R = mulberry32(47);
    x.fillStyle = css(PAL.stoneShadow); x.fillRect(0, 0, w, h); // mortar gaps (legible joints)
    // B33: was a tight cell=16 grid of near-uniform circles → read as a polka-dot bath mat.
    // Now irregular interlocking stones: bigger + varied cell, ±2.5 px position jitter, 58-95%
    // size variance, ±0.45 rad rotation, per-stone tone. Keeps joint lines legible (mortar bg +
    // grit) without becoming mush at the ~8 m the player actually stands.
    const cell = 19;
    for (let gy = 0; gy < h / cell + 1; gy++) {
      for (let gx = 0; gx < w / cell + 1; gx++) {
        const off = (gy % 2) * cell * 0.5;
        const px = gx * cell + off + (R() - 0.5) * 4;
        const py = gy * cell + (R() - 0.5) * 4;
        const sf = 0.8 + R() * 0.22;                 // fill 80-102% of the cell: packed stones, thin joints (dots came from big gaps)
        const rw = cell * sf, rh = cell * sf * (0.82 + R() * 0.2);
        const rot = (R() - 0.5) * 0.9;
        const tone = [PAL.cobble, PAL.stoneMid, PAL.stoneLight, 0x8b847a, 0x766f66][Math.floor(R() * 5)];
        x.fillStyle = css(tone);
        x.beginPath(); x.ellipse(px + rw / 2, py + rh / 2, rw / 2, rh / 2, rot, 0, 7); x.fill();
        // top highlight + bottom shade = chunky relief, follow the stone's own rotation
        x.fillStyle = rgba(0xffffff, 0.15);
        x.beginPath(); x.ellipse(px + rw / 2, py + rh * 0.34, rw * 0.34, rh * 0.2, rot, 0, 7); x.fill();
        x.fillStyle = rgba(0x1a1a1a, 0.24);
        x.beginPath(); x.ellipse(px + rw / 2, py + rh * 0.78, rw * 0.38, rh * 0.16, rot, 0, 7); x.fill();
      }
    }
    for (let i = 0; i < 55; i++) blobWrap(x, R() * w, R() * h, 3 + R() * 8, rgba(PAL.soil, 0.28), w, h); // grit in gaps
  },
  soil(k) {
    const { c: x, w, h } = k; const R = mulberry32(349);
    x.fillStyle = css(PAL.soil); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 22, rgba(PAL.mapBrown, 0.5), w, h);
    for (let i = 0; i < 8; i++) blobWrap(x, R() * w, R() * h, 10 + R() * 18, rgba(0x2a1f0c, 0.45), w, h);
    for (let y = 0; y < h; y += 13) { // furrows
      x.fillStyle = rgba(0x241a09, 0.55); x.fillRect(0, y, w, 5);
      x.fillStyle = rgba(PAL.dirt, 0.42); x.fillRect(0, y + 6, w, 4);
    }
    for (let i = 0; i < 70; i++) { x.fillStyle = rgba(PAL.stoneMid, 0.35); x.beginPath(); x.arc(R() * w, R() * h, 1 + R() * 2, 0, 7); x.fill(); }
    for (let i = 0; i < 40; i++) stroke(x, R() * w, R() * h, 3 + R() * 5, -1.4, 1.2, rgba(PAL.canopy, 0.3));
  },
  hay(k) {
    const { c: x, w, h } = k; const R = mulberry32(331);
    x.fillStyle = css(PAL.hay); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 20, rgba(PAL.mapBrown, 0.35), w, h);
    for (let i = 0; i < 10; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 16, rgba(0xf0dfa0, 0.4), w, h);
    for (let i = 0; i < 460; i++) stroke(x, R() * w, R() * h, 5 + R() * 16, (R() - 0.5) * 0.6, 1.3, R() < 0.5 ? rgba(0x8a6a2a, 0.5) : rgba(0xf2e3a8, 0.45));
  },
  /**
   * D6 (DESIGN_DECISIONS): WARM CREAM ashlar — sun #F6DC9D, mid #C99D69, shaded block
   #C08F5A; the cool stoneShadow only survives deep in mortar joints/pitting. This is the
   * Abbey's signature read from every approach in canon shots (abbey_valley_aerial.jpg).
   */
  limestone(k) {
    const { c: x, w, h } = k; const R = mulberry32(59);
    const SUN = 0xf6dc9d, MID = 0xc99d69, SHADE = 0xc08f5a;
    x.fillStyle = css(mixHex(MID, 0x8a6b45, 0.35)); x.fillRect(0, 0, w, h);
    const rows = 8, rh = h / rows;
    for (let r = 0; r < rows; r++) {
      const y0 = r * rh;
      let px = (r % 2) * -14 - R() * 20;
      while (px < w) {
        const bw = 24 + R() * 26;
        const t = R();
        const tone = t < 0.42 ? mixHex(SUN, MID, R() * 0.7) : t < 0.8 ? mixHex(MID, SHADE, R() * 0.8) : mixHex(SHADE, 0x8a6b45, R() * 0.7);
        x.fillStyle = css(tone);
        x.fillRect(px + 1.5, y0 + 1.5, bw - 3, rh - 3);
        // chiselled face — warm top bevel, cool only in the deep bottom relief
        x.fillStyle = rgba(0xfff4d8, 0.22); x.fillRect(px + 2.5, y0 + 2.5, bw - 5, 2.2);
        x.fillStyle = rgba(0x5b6060, 0.22); x.fillRect(px + 2.5, y0 + rh - 4.5, bw - 5, 2.4);
        // pitting — the only place cool shadow-grey is allowed to show
        for (let i = 0; i < 4; i++) {
          x.fillStyle = rgba(0x6b5638, 0.35);
          x.beginPath(); x.arc(px + 3 + R() * (bw - 6), y0 + 3 + R() * (rh - 6), 0.8 + R() * 1.5, 0, 7); x.fill();
        }
        px += bw;
      }
      x.fillStyle = rgba(0x6b5638, 0.5); x.fillRect(0, y0, w, 1.6); // warm mortar course line
    }
    for (let i = 0; i < 12; i++) blobWrap(x, R() * w, R() * h, 4 + R() * 10, rgba(0x8a6b45, 0.2), w, h);   // sun-baked streaks
    for (let i = 0; i < 6; i++) blobWrap(x, R() * w, R() * h, 3 + R() * 8, rgba(PAL.stoneShadow, 0.14), w, h); // damp crevices
  },
  rock(k) {
    const { c: x, w, h } = k; const R = mulberry32(71);
    x.fillStyle = css(PAL.stoneShadow); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 22; i++) blobWrap(x, R() * w, R() * h, 10 + R() * 26, rgba(PAL.stoneMid, 0.55), w, h);
    for (let i = 0; i < 12; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 20, rgba(0x3a3f45, 0.5), w, h);
    for (let i = 0; i < 34; i++) { // strata cracks
      let px = R() * w, py = R() * h;
      x.strokeStyle = rgba(0x21252b, 0.55); x.lineWidth = 1 + R() * 1.6;
      x.beginPath(); x.moveTo(px, py);
      for (let s = 0; s < 5; s++) { px += (R() - 0.5) * 26; py += (R() - 0.3) * 20; x.lineTo(px, py); }
      x.stroke();
    }
    for (let i = 0; i < 30; i++) blobWrap(x, R() * w, R() * h, 3 + R() * 8, rgba(0xa8b0b8, 0.3), w, h); // quartz highlights
  },
  bark(k) {
    const { c: x, w, h } = k; const R = mulberry32(83);
    x.fillStyle = css(PAL.bark); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) blobWrap(x, R() * w, R() * h, 6 + R() * 18, rgba(PAL.woodDark, 0.5), w, h);
    for (let i = 0; i < 70; i++) { // vertical furrows (wrap in y so planks read continuous)
      const px = R() * w;
      x.strokeStyle = R() < 0.5 ? rgba(0x33240f, 0.55) : rgba(0x9a7a4e, 0.35);
      x.lineWidth = 1 + R() * 2.4;
      x.beginPath();
      let py = 0, cx = px;
      x.moveTo(cx, py);
      while (py < h) { py += 10 + R() * 16; cx += (R() - 0.5) * 5; x.lineTo(cx, py); }
      x.stroke();
    }
    for (let i = 0; i < 10; i++) { // knots
      const px = R() * w, py = R() * h;
      x.fillStyle = rgba(0x2e2010, 0.6);
      x.beginPath(); x.ellipse(px, py, 2.5 + R() * 3, 4 + R() * 5, 0, 0, 7); x.fill();
    }
  },
  pineNeedle(k) {
    const { c: x, w, h } = k; const R = mulberry32(97);
    x.fillStyle = css(PAL.pine); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 20; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 22, rgba(0x1e3f27, 0.6), w, h);
    for (let i = 0; i < 14; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 18, rgba(PAL.canopy, 0.4), w, h);
    for (let i = 0; i < 520; i++) { // needles in whorls
      const px = R() * w, py = R() * h, a = R() * Math.PI * 2;
      stroke(x, px, py, 3 + R() * 7, a, 1.1, R() < 0.4 ? rgba(0x86a05a, 0.4) : rgba(0x16301d, 0.55));
    }
  },
  leaf(k) {
    const { c: x, w, h } = k; const R = mulberry32(113);
    x.fillStyle = css(PAL.canopy); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 24; i++) blobWrap(x, R() * w, R() * h, 7 + R() * 16, rgba(PAL.canopySun, 0.5), w, h);
    for (let i = 0; i < 16; i++) blobWrap(x, R() * w, R() * h, 7 + R() * 18, rgba(PAL.oliveDeep, 0.55), w, h);
    for (let i = 0; i < 300; i++) { // leaf clusters as tiny arcs
      const px = R() * w, py = R() * h, r = 2 + R() * 4;
      x.fillStyle = rgba(mixHex(PAL.canopy, PAL.canopySun, R()), 0.5);
      x.beginPath(); x.arc(px, py, r, 0.3, 3.6); x.fill();
    }
    for (let i = 0; i < 40; i++) { // sky holes read as dark gaps
      x.fillStyle = rgba(0x1a2612, 0.5);
      x.beginPath(); x.arc(R() * w, R() * h, 1 + R() * 2.5, 0, 7); x.fill();
    }
  },
  water(k) {
    const { c: x, w, h } = k; const R = mulberry32(131);
    x.fillStyle = css(PAL.waterDeep); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const y = R() * h;
      x.strokeStyle = rgba(PAL.water, 0.55); x.lineWidth = 3 + R() * 8;
      x.beginPath(); x.moveTo(0, y);
      for (let px = 0; px <= w; px += 16) x.lineTo(px, y + Math.sin(px * 0.12 + i) * 3);
      x.stroke();
    }
    for (let i = 0; i < 60; i++) stroke(x, R() * w, R() * h, 6 + R() * 22, 0, 1.4, rgba(0xdfeef8, 0.28));
  },
  plaster(k) {
    const { c: x, w, h } = k; const R = mulberry32(149);
    x.fillStyle = css(PAL.ivory); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) blobWrap(x, R() * w, R() * h, 8 + R() * 22, rgba(PAL.parchment, 0.4), w, h);
    for (let i = 0; i < 10; i++) blobWrap(x, R() * w, R() * h, 10 + R() * 20, rgba(PAL.stoneMid, 0.2), w, h);
    for (let i = 0; i < 160; i++) stroke(x, R() * w, R() * h, 3 + R() * 8, R() * 3.14, 1.1, rgba(0x8a7f66, 0.2)); // trowel marks
  },
  moss(k) {
    const { c: x, w, h } = k; const R = mulberry32(163);
    x.fillStyle = css(PAL.grassShadow); x.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) blobWrap(x, R() * w, R() * h, 6 + R() * 16, rgba(PAL.pine, 0.55), w, h);
    for (let i = 0; i < 16; i++) blobWrap(x, R() * w, R() * h, 5 + R() * 12, rgba(PAL.canopySun, 0.3), w, h);
    for (let i = 0; i < 240; i++) stroke(x, R() * w, R() * h, 2 + R() * 4, -1.2 + (R() - 0.5), 1.2, rgba(0x22331b, 0.5));
  },
};

let _atlasTex: THREE.CanvasTexture | null = null;
export function atlasTexture(): THREE.CanvasTexture {
  if (_atlasTex) return _atlasTex;
  const cv = makeCanvas(TILE_PX * ATLAS_COLS, TILE_PX * Math.ceil(ATLAS_TILES.length / ATLAS_COLS));
  const { c } = cv;
  c.fillStyle = '#000'; c.fillRect(0, 0, cv.w, cv.h);
  ATLAS_TILES.forEach((t, i) => {
    c.save();
    c.translate((i % ATLAS_COLS) * TILE_PX, Math.floor(i / ATLAS_COLS) * TILE_PX);
    c.beginPath(); c.rect(0, 0, TILE_PX, TILE_PX); c.clip();
    painters[t]({ c, w: TILE_PX, h: TILE_PX, canvas: cv.canvas });
    c.restore();
  });
  _atlasTex = toTex(cv.canvas);
  _atlasTex.repeat.set(1, 1);
  return _atlasTex;
}
/** atlas tile uv box (v flipped for three's GL convention) */
export function tileUV(tile: AtlasTile): { u0: number; v0: number; du: number; dv: number } {
  const i = TILE_IDX[tile];
  const cols = ATLAS_COLS, rows = Math.ceil(ATLAS_TILES.length / ATLAS_COLS);
  const u0 = (i % cols) / cols;
  const v1 = 1 - Math.floor(i / cols) / rows;
  return { u0: u0 + 0.5 / (cols * TILE_PX), v0: v1 - 1 / rows + 0.5 / (rows * TILE_PX), du: 1 / cols - 1 / (cols * TILE_PX), dv: 1 / rows - 1 / (rows * TILE_PX) };
}

/** Dedicated tiling texture for one ground/prop tile (RepeatWrapping, metres per tile). */
const _tileTex: Partial<Record<AtlasTile, THREE.CanvasTexture>> = {};
export function tileTexture(tile: AtlasTile): THREE.CanvasTexture {
  const hit = _tileTex[tile];
  if (hit) return hit;
  const k = makeCanvas(TILE_PX);
  painters[tile]({ c: k.c, w: TILE_PX, h: TILE_PX, canvas: k.canvas });
  const t = toTex(k.canvas);
  _tileTex[tile] = t;
  return t;
}

// ---------------------------------------------------------------- macro mottle
// Large-scale (per-tile 2×2 bilinear average kills fine detail at distance, so the
// silhouette of light/shade variation must live in a coarse layer instead).

let _mottleTex: THREE.CanvasTexture | null = null;
export function mottleTexture(): THREE.CanvasTexture {
  if (_mottleTex) return _mottleTex;
  const N = 256;
  const k = makeCanvas(N); const { c } = k;
  const img = c.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = cfbm(x / N * 6, y / N * 6, 6, 4, 900);
    const n2 = cfbm(x / N * 18, y / N * 18, 18, 2, 1500);
    const v = Math.min(1, Math.max(0, 0.55 + (n - 0.5) * 1.5 + (n2 - 0.5) * 0.35));
    const i = (y * N + x) * 4;
    img.data[i] = 255; img.data[i + 1] = 255; img.data[i + 2] = 255;
    img.data[i + 3] = Math.round(v * 255);
    img.data[3] = 255;
  }
  c.putImageData(img, 0, 0);
  _mottleTex = toTex(k.canvas, { srgb: false });
  return _mottleTex;
}

// ---------------------------------------------------------------- ground detail layers
// Multiplier maps (mean ≈ 1.0): the shader multiplies them into the baked macro map so
// cobbles and grass blades stay crisp up close while the bake carries the colour design.

let _detail: { grassD: THREE.CanvasTexture; paveD: THREE.CanvasTexture } | null = null;
export function grassDetailTextures(): { grassD: THREE.CanvasTexture; paveD: THREE.CanvasTexture } {
  if (_detail) return _detail;
  // grass: sun patches, shade pockets, blade strokes — 2.5 m tile
  const g = makeCanvas(128); const gc = g.c; const GR = mulberry32(1301);
  gc.fillStyle = 'rgb(212,212,212)'; gc.fillRect(0, 0, g.w, g.h);
  for (let i = 0; i < 16; i++) blobWrap(gc, GR() * g.w, GR() * g.h, 8 + GR() * 22, 'rgba(255,250,225,0.5)', g.w, g.h);
  for (let i = 0; i < 14; i++) blobWrap(gc, GR() * g.w, GR() * g.h, 8 + GR() * 20, 'rgba(90,105,80,0.45)', g.w, g.h);
  for (let i = 0; i < 520; i++) {
    const px = GR() * g.w, py = GR() * g.h;
    stroke(gc, px, py, 3 + GR() * 6, -Math.PI / 2 + (GR() - 0.5) * 0.9, 1.2,
      GR() < 0.5 ? 'rgba(255,246,205,0.5)' : 'rgba(80,96,68,0.5)');
  }
  for (let i = 0; i < 22; i++) blobWrap(gc, GR() * g.w, GR() * g.h, 1.8, 'rgba(255,240,150,0.6)', g.w, g.h);
  for (let i = 0; i < 16; i++) blobWrap(gc, GR() * g.w, GR() * g.h, 1.6, 'rgba(255,255,255,0.6)', g.w, g.h);
  const grassD = toTex(g.canvas);

  // paving: chunky flagstones + grit — 1.0 m tile
  const p = makeCanvas(128); const pc = p.c; const PR = mulberry32(1303);
  pc.fillStyle = 'rgb(120,118,112)'; pc.fillRect(0, 0, p.w, p.h);
  // B33: was small stones (~34-44% of cell) on a jitter-free cell=21 grid → read as a polka-dot
  // bath mat on every paved area the splat shader paints (mine yard in particular). Packed to
  // 80-100% of cell (thin legible joints) + position jitter + tone spread, like the cobble fix.
  const cell = 20;
  for (let gy = 0; gy < Math.ceil(p.h / cell) + 1; gy++) {
    for (let gx = 0; gx < Math.ceil(p.w / cell) + 1; gx++) {
      const off = (gy % 2) * cell * 0.5;
      const cx = gx * cell + off + cell / 2 + (PR() - 0.5) * 4, cy = gy * cell + cell / 2 + (PR() - 0.5) * 4;
      const rw = cell * (0.62 + PR() * 0.2), rh = cell * (0.55 + PR() * 0.22);
      const tone = 150 + Math.floor(PR() * 92);
      pc.fillStyle = `rgb(${tone},${tone - 4},${tone - 12})`;
      pc.beginPath(); pc.ellipse(cx, cy, rw, rh, (PR() - 0.5) * 0.7, 0, 7); pc.fill();
      pc.fillStyle = 'rgba(255,255,255,0.26)';
      pc.beginPath(); pc.ellipse(cx - rw * 0.2, cy - rh * 0.3, rw * 0.5, rh * 0.34, 0, 0, 7); pc.fill();
      pc.fillStyle = 'rgba(40,42,45,0.32)';
      pc.beginPath(); pc.ellipse(cx + rw * 0.15, cy + rh * 0.55, rw * 0.6, rh * 0.24, 0, 0, 7); pc.fill();
    }
  }
  for (let i = 0; i < 70; i++) {
    pc.fillStyle = `rgba(${60 + PR() * 60 | 0},${58 + PR() * 55 | 0},${50 + PR() * 45 | 0},0.5)`;
    pc.beginPath(); pc.arc(PR() * p.w, PR() * p.h, 1 + PR() * 2.6, 0, 7); pc.fill();
  }
  const paveD = toTex(p.canvas);
  _detail = { grassD, paveD };
  return _detail;
}

// ---------------------------------------------------------------- foliage cards (alpha cut-outs)
// Billboard silhouettes with real alpha holes: one alpha-tested Lambert draw call
// (or one InstancedMesh) gives whole forests of readable stylised foliage.

export type CardKind = 'leaf' | 'leafRound' | 'pine' | 'grass' | 'grassFlowers' | 'bush' | 'grape' | 'fern' | 'reed';

let _cards: Partial<Record<CardKind, THREE.CanvasTexture>> = {};
export function cardTexture(kind: CardKind): THREE.CanvasTexture {
  const cached = _cards[kind];
  if (cached) return cached;
  const N = 128;
  const k = makeCanvas(N); const { c, w, h } = k;
  const R = mulberry32(kind.length * 977 + 17);
  c.clearRect(0, 0, w, h);
  const paintCluster = (cx: number, cy: number, r: number, base: number, hi: number) => {
    for (let i = 0; i < 26; i++) {
      const a = R() * Math.PI * 2, rr = R() * r;
      const px = cx + Math.cos(a) * rr, py = cy + Math.sin(a) * rr * 0.85;
      c.fillStyle = css(mixHex(base, hi, R()));
      c.beginPath(); c.ellipse(px, py, 3 + R() * 6, 2.5 + R() * 4, R() * 3, 0, 7); c.fill();
    }
    // holes so the silhouette is irregular
    for (let i = 0; i < 7; i++) {
      c.save(); c.globalCompositeOperation = 'destination-out';
      c.beginPath(); c.ellipse(cx + (R() - 0.5) * r * 1.6, cy + (R() - 0.5) * r * 1.4, 2 + R() * 5, 2 + R() * 4, 0, 0, 7); c.fill();
      c.restore();
    }
  };
  if (kind === 'leaf' || kind === 'leafRound') {
    // brighter, sun-kissed canopies — dark-only foliage reads as dead wood at play distance
    const LEAF_HI = mixHex(PAL.canopySun, 0xa8bf5e, 0.5);
    paintCluster(w / 2, h / 2, w * 0.44, PAL.canopy, LEAF_HI);
    if (kind === 'leafRound') paintCluster(w / 2, h * 0.62, w * 0.3, PAL.canopy, PAL.canopySun);
  } else if (kind === 'pine') {
    for (let i = 0; i < 34; i++) { // downward needle sprays
      const px = 12 + R() * (w - 24), py = 8 + R() * (h - 16);
      c.strokeStyle = css(mixHex(PAL.pine, PAL.canopy, R() * 0.7));
      c.lineWidth = 2 + R() * 3.5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(px, py);
      c.quadraticCurveTo(px + (R() - 0.5) * 14, py + 10, px + (R() - 0.5) * 26, py + 16 + R() * 12);
      c.stroke();
    }
    for (let i = 0; i < 14; i++) blob(c, R() * w, R() * h, 5 + R() * 9, rgba(PAL.pine, 0.9));
  } else if (kind === 'grass' || kind === 'grassFlowers') {
    for (let i = 0; i < 34; i++) { // blade fan rising from the bottom edge
      const bx = w * 0.5 + (R() - 0.5) * w * 0.72;
      const topY = h * (0.05 + R() * 0.5);
      const lean = (R() - 0.5) * w * 0.5;
      c.strokeStyle = css(mixHex(R() < 0.4 ? PAL.grassShadow : PAL.grassBase, PAL.grassSun, R()));
      c.lineWidth = 2.2 + R() * 3.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(bx, h);
      c.quadraticCurveTo(bx + lean * 0.4, h * 0.55, bx + lean, topY);
      c.stroke();
    }
    if (kind === 'grassFlowers') {
      for (let i = 0; i < 10; i++) {
        c.fillStyle = css(R() < 0.45 ? PAL.stormwindGold : R() < 0.7 ? 0xfafafa : 0xc26bd8);
        c.beginPath(); c.arc(w * 0.5 + (R() - 0.5) * w * 0.6, h * (0.18 + R() * 0.4), 2.4 + R() * 2.6, 0, 7); c.fill();
      }
    }
  } else if (kind === 'bush' || kind === 'fern') {
    paintCluster(w / 2, h * 0.62, w * 0.4, PAL.canopy, PAL.canopySun);
    for (let i = 0; i < 16; i++) {
      c.strokeStyle = css(mixHex(PAL.grassShadow, PAL.canopy, R()));
      c.lineWidth = 2 + R() * 3;
      c.beginPath(); c.moveTo(w / 2, h);
      c.quadraticCurveTo(w / 2 + (R() - 0.5) * 40, h * 0.5, w / 2 + (R() - 0.5) * w * 0.8, h * (0.1 + R() * 0.4));
      c.stroke();
    }
  } else if (kind === 'grape') {
    paintCluster(w / 2, h * 0.4, w * 0.4, PAL.canopy, PAL.canopySun);
    for (let cl = 0; cl < 4; cl++) { // hanging clusters — D6-notes maroon, NOT purple
      const cx = w * (0.22 + cl * 0.19), cy = h * (0.55 + R() * 0.1);
      for (let b = 0; b < 16; b++) {
        c.fillStyle = css(R() < 0.3 ? 0x8a4a2c : R() < 0.75 ? 0x5b2e19 : 0x441e11);
        c.beginPath(); c.arc(cx + (R() - 0.5) * 13, cy + b * 2.4 - 8, 3.4 + R() * 1.4, 0, 7); c.fill();
      }
    }
  } else {
    for (let i = 0; i < 40; i++) { // reeds: tall thin strokes
      const bx = R() * w;
      c.strokeStyle = css(mixHex(PAL.oliveDeep, PAL.canopySun, R()));
      c.lineWidth = 1.8 + R() * 2.4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(bx, h); c.quadraticCurveTo(bx + (R() - 0.5) * 12, h * 0.4, bx + (R() - 0.5) * 22, h * 0.02);
      c.stroke();
    }
  }
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  _cards[kind] = t;
  return t;
}

// ---------------------------------------------------------------- one-off textures

export interface RoofUVBox { u0: number; v0: number; u1: number; v1: number }

/** Terracotta roof: vertical rows of half-round tiles with a dark ridge cap. */
export function roofTexture(): { tex: THREE.CanvasTexture; uvBox: RoofUVBox } {
  // D6: terracotta tuned to canon #C0532C sun / #B04729 mid over #7d3826 shadow
  const ROOF_SUN = 0xc0532c, ROOF_MID = 0xb04729;
  const N = 256;
  const k = makeCanvas(N); const { c, w, h } = k; const R = mulberry32(211);
  c.fillStyle = css(PAL.roofTileDark); c.fillRect(0, 0, w, h);
  const cols = 9, cw = w / cols;
  for (let i = 0; i < cols; i++) {
    const x0 = i * cw;
    const tone = mixHex(mixHex(ROOF_MID, ROOF_SUN, 0.4), PAL.roofTileDark, 0.15 + R() * 0.35);
    const g = c.createLinearGradient(x0, 0, x0 + cw, 0);
    g.addColorStop(0, rgba(PAL.roofTileDark, 0.85));
    g.addColorStop(0.32, css(tone));
    g.addColorStop(0.62, css(mixHex(tone, 0xe08a5c, 0.18)));
    g.addColorStop(1, rgba(PAL.roofTileDark, 0.8));
    c.fillStyle = g;
    c.fillRect(x0 + 1, 0, cw - 2, h);
    // tile segments (course breaks) + chips
    for (let y = 0; y < h; y += 22) {
      c.fillStyle = rgba(0x2a1109, 0.5); c.fillRect(x0 + 1, y, cw - 2, 2);
      if (R() < 0.4) { c.fillStyle = rgba(PAL.roofTileDark, 0.6); c.fillRect(x0 + 1 + R() * (cw - 8), y + 2, 4 + R() * 5, 6 + R() * 8); }
    }
  }
  for (let i = 0; i < 40; i++) blobWrap(c, R() * w, R() * h, 4 + R() * 12, rgba(0x3a1a10, 0.28), w, h);
  for (let i = 0; i < 26; i++) blobWrap(c, R() * w, R() * h, 3 + R() * 9, rgba(PAL.stoneLight, 0.14), w, h);
  const tex = toTex(k.canvas);
  // roof planes keep full 0..1 uv; texture itself repeats via .repeat
  return { tex, uvBox: { u0: 0, v0: 0, u1: 1, v1: 1 } };
}

/** Stormwind banner cloth: blue field + gold lion-ish crest + gold fringe. */
export function bannerTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128, 176); const { c, w, h } = k; const R = mulberry32(223);
  c.fillStyle = css(PAL.bannerBlue); c.fillRect(0, 0, w, h);
  for (let i = 0; i < 14; i++) blobWrap(c, R() * w, R() * h, 12 + R() * 26, rgba(PAL.stormwindBlue, 0.5), w, h);
  for (let i = 0; i < 10; i++) blobWrap(c, R() * w, R() * h, 10 + R() * 20, rgba(0x16264f, 0.45), w, h);
  // gold border
  c.strokeStyle = css(PAL.stormwindGold); c.lineWidth = 5;
  c.strokeRect(6, 4, w - 12, h - 14);
  // stylised lion rampant silhouette (blocky heraldry, reads at 40 m)
  c.fillStyle = css(PAL.stormwindGold);
  const cx = w / 2, cy = h / 2;
  c.beginPath();
  c.moveTo(cx - 16, cy + 34); c.lineTo(cx - 8, cy + 8); c.lineTo(cx - 22, cy - 4);
  c.lineTo(cx - 6, cy - 8); c.lineTo(cx - 10, cy - 30); c.lineTo(cx + 2, cy - 14);
  c.lineTo(cx + 16, cy - 34); c.lineTo(cx + 12, cy - 6); c.lineTo(cx + 26, cy + 2);
  c.lineTo(cx + 10, cy + 6); c.lineTo(cx + 18, cy + 34); c.closePath(); c.fill();
  // cloth weave + worn hem
  for (let i = 0; i < 90; i++) stroke(c, R() * w, R() * h, 4 + R() * 12, Math.PI / 2, 1, rgba(0x000000, 0.1));
  c.fillStyle = rgba(0x101828, 0.5);
  for (let x = 0; x < w; x += 8) c.fillRect(x, h - 10 + (R() - 0.5) * 6, 6, 10);
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Rose window: glowing stained-glass wheel (lore §3). */
export function roseWindowTexture(): THREE.CanvasTexture {
  const N = 256;
  const k = makeCanvas(N); const { c, w, h } = k;
  const cx = w / 2, cy = h / 2;
  c.fillStyle = '#0b1220'; c.fillRect(0, 0, w, h);
  c.beginPath(); c.arc(cx, cy, N / 2 - 4, 0, 7); c.fillStyle = css(PAL.stoneMid); c.fill();
  c.beginPath(); c.arc(cx, cy, N / 2 - 16, 0, 7);
  const gg = c.createRadialGradient(cx, cy, 4, cx, cy, N / 2);
  gg.addColorStop(0, '#fff0b0');
  gg.addColorStop(0.32, css(0xd4a72c));               // fleur gold (D6)
  gg.addColorStop(0.7, css(0x2e86c8));                // cobalt (D6)
  gg.addColorStop(1, '#1b4a7a');
  c.fillStyle = gg; c.fill();
  // petals: cobalt #2E86C8 + teal #49A8BE alternation with fleur-gold accents (D6)
  const glass = [0x2e86c8, 0x49a8be, 0xd4a72c, 0x49a8be, 0x2e86c8, 0xd4a72c];
  for (let i = 0; i < 12; i++) { // petals
    const a = (i / 12) * Math.PI * 2;
    c.save(); c.translate(cx, cy); c.rotate(a);
    c.fillStyle = rgba(glass[i % glass.length], 0.9);
    c.beginPath(); c.ellipse(0, -N * 0.28, N * 0.075, N * 0.16, 0, 0, 7); c.fill();
    c.strokeStyle = rgba(0x0b1220, 0.9); c.lineWidth = 3; c.stroke();
    c.restore();
  }
  c.strokeStyle = css(PAL.goldTrim); c.lineWidth = 5;
  c.beginPath(); c.arc(cx, cy, N * 0.2, 0, 7); c.stroke();
  c.beginPath(); c.arc(cx, cy, N * 0.42, 0, 7); c.stroke();
  for (let i = 0; i < 12; i++) { // tracery spokes
    const a = (i / 12) * Math.PI * 2;
    c.strokeStyle = rgba(0x2b2f36, 0.95); c.lineWidth = 4;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * N * 0.09, cy + Math.sin(a) * N * 0.09);
    c.lineTo(cx + Math.cos(a) * N * 0.46, cy + Math.sin(a) * N * 0.46); c.stroke();
  }
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Lancet saint window: narrow arch, blue robe + gold halo figure. */
export function lancetTexture(seed = 1): THREE.CanvasTexture {
  const k = makeCanvas(64, 128); const { c, w, h } = k; const R = mulberry32(seed);
  c.fillStyle = '#0a1428'; c.fillRect(0, 0, w, h);
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, css(PAL.stormwindGold)); g.addColorStop(0.3, css(PAL.stormwindBlue)); g.addColorStop(1, '#101f3d');
  c.fillStyle = g; c.fillRect(4, 4, w - 8, h - 8);
  c.fillStyle = css(PAL.stormwindGold); // halo
  c.beginPath(); c.arc(w / 2, h * 0.3, 10, 0, 7); c.fill();
  c.fillStyle = css(R() < 0.5 ? 0x3f6fbf : 0x8d3b3b); // robe
  c.beginPath(); c.moveTo(w / 2 - 13, h - 10); c.lineTo(w / 2, h * 0.36); c.lineTo(w / 2 + 13, h - 10); c.closePath(); c.fill();
  c.fillStyle = rgba(PAL.ivory, 0.85);
  c.beginPath(); c.arc(w / 2, h * 0.3, 5.5, 0, 7); c.fill();
  for (let y = 10; y < h; y += 14) { c.fillStyle = rgba(0x0a1428, 0.85); c.fillRect(4, y, w - 8, 2.5); } // lead cames
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Soft round puff used for clouds, mist and glow (alpha-only look, white rgb). */
// PERF(B1): memoised by (power,seed) so a mist/cloud puff is never re-baked or re-uploaded on a
// later request. It is one large radial blob plus nine soft sub-blobs — all very low frequency —
// so a 64² source minifies to the same silhouette as 128² on screen while using a quarter of the
// VRAM and a shorter mip chain. Signature unchanged (power still accepted, still unused).
const _puff: Record<string, THREE.CanvasTexture> = {};
export function puffTexture(power: number = 1.6, seed = 5): THREE.CanvasTexture {
  const key = `${power}|${seed}`;
  const hit = _puff[key];
  if (hit) return hit;
  const N = 64;
  const k = makeCanvas(N); const { c, w, h } = k; const R = mulberry32(seed);
  c.fillStyle = 'rgba(255,255,255,0)'; c.fillRect(0, 0, w, h);
  blob(c, w / 2, h / 2, w * 0.5, 'rgba(255,255,255,0.95)');
  for (let i = 0; i < 9; i++) blob(c, w / 2 + (R() - 0.5) * w * 0.4, h / 2 + (R() - 0.5) * h * 0.36, w * (0.12 + R() * 0.16), 'rgba(255,255,255,0.55)');
  const t = toTex(k.canvas, { srgb: false });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  void power;
  _puff[key] = t;
  return t;
}

/** Radial glow (lantern halos, level-up burst, waterfall mist). */
// PERF(B1): the warm AND cold glow materials ask for the SAME (0.9,0.0) mask, so the map is
// cached by (inner,outer) — one shared 64² texture instead of two identical 128² uploads.
// A pure radial gradient carries no high-frequency detail, so 64² is indistinguishable from
// 128² once the additive billboard is minified through the mipmap chain. Static + memoised:
// zero re-paint/re-upload risk if a caller ever reaches for it again.
const _glow: Record<string, THREE.CanvasTexture> = {};
export function glowTexture(inner: number = 0.9, outer: number = 0.0): THREE.CanvasTexture {
  const key = `${inner}|${outer}`;
  const hit = _glow[key];
  if (hit) return hit;
  const N = 64;
  const k = makeCanvas(N); const { c, w, h } = k;
  const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, `rgba(255,255,255,${inner})`);
  g.addColorStop(0.45, `rgba(255,255,255,${(inner + outer) / 2 * 0.55})`);
  g.addColorStop(1, `rgba(255,255,255,${outer})`);
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const t = toTex(k.canvas, { srgb: false });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  _glow[key] = t;
  return t;
}

/** Sun disc with a long soft corona (billboard, additive). */
// PERF(B1): 256² → 128². The corona is a smooth radial gradient and the 16 rays are additive
// and α≤0.11, so a 128² source (with the ray radii + widths halved to keep the composition
// identical) minifies to the same sky disc at a quarter of the VRAM and a shorter mip chain.
// ClampToEdge additive billboard — never tiles across a wall/ground, so no blur risk.
export function sunTexture(): THREE.CanvasTexture {
  const N = 128;
  const k = makeCanvas(N); const { c, w, h } = k;
  const cx = w / 2, cy = h / 2;
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, cx);
  g.addColorStop(0, 'rgba(255,252,236,1)');
  g.addColorStop(0.1, 'rgba(255,240,200,0.92)');
  g.addColorStop(0.28, 'rgba(255,214,150,0.42)');
  g.addColorStop(0.55, 'rgba(255,190,130,0.14)');
  g.addColorStop(1, 'rgba(255,180,120,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) { // rays (radii/width halved from the old 256² source)
    const a = (i / 16) * Math.PI * 2;
    c.strokeStyle = `rgba(255,236,200,${0.05 + (i % 3) * 0.03})`;
    c.lineWidth = 1.5 + (i % 4) * 1.5;
    c.beginPath(); c.moveTo(cx + Math.cos(a) * 10, cy + Math.sin(a) * 10);
    c.lineTo(cx + Math.cos(a) * 59, cy + Math.sin(a) * 59); c.stroke();
  }
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Weathered wood planks (shacks, carts, crate faces, notice boards). */
export function plankTexture(base: number = PAL.woodOak, dark: number = PAL.woodDark, seed = 7): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(seed);
  c.fillStyle = css(base); c.fillRect(0, 0, w, h);
  const rows = 6, rh = h / rows;
  for (let r = 0; r < rows; r++) {
    c.fillStyle = css(mixHex(base, dark, 0.1 + R() * 0.5));
    c.fillRect(0, r * rh + 1.5, w, rh - 3);
    for (let i = 0; i < 22; i++) stroke(c, R() * w, r * rh + 3 + R() * (rh - 6), 8 + R() * 30, (R() - 0.5) * 0.14, 1.2, rgba(dark, 0.35));
    c.fillStyle = rgba(0x1a1008, 0.55); c.fillRect(0, r * rh, w, 2);
  }
  for (let i = 0; i < 16; i++) blobWrap(c, R() * w, R() * h, 3 + R() * 9, rgba(dark, 0.3), w, h);
  return toTex(k.canvas);
}

/** Parchment (used by UI via the exported painter, and by notice boards / manifest crates). */
export function paintParchment(k: C2): void {
  const { c, w, h } = k; const R = mulberry32(307);
  c.fillStyle = css(PAL.parchment); c.fillRect(0, 0, w, h);
  for (let i = 0; i < 22; i++) blobWrap(c, R() * w, R() * h, 10 + R() * 30, rgba(PAL.ivory, 0.5), w, h);
  for (let i = 0; i < 16; i++) blobWrap(c, R() * w, R() * h, 8 + R() * 24, rgba(0x6d5a3a, 0.3), w, h);
  for (let i = 0; i < 8; i++) blobWrap(c, R() * w, R() * h, 20 + R() * 40, rgba(0x4a3a1e, 0.16), w, h); // aged edges
  for (let i = 0; i < 120; i++) stroke(c, R() * w, R() * h, 3 + R() * 10, R() * 3.14, 1, rgba(0x5c4a28, 0.12));
}
export function parchmentTexture(): THREE.CanvasTexture {
  const k = makeCanvas(256); paintParchment(k); return toTex(k.canvas);
}

/** Grape leaf canopy card + hanging cluster look (vineyard). */
export function grapeTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(401);
  c.fillStyle = css(PAL.oliveDeep); c.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) blobWrap(c, R() * w, R() * h, 6 + R() * 14, rgba(PAL.canopy, 0.65), w, h);
  for (let i = 0; i < 16; i++) blobWrap(c, R() * w, R() * h, 5 + R() * 12, rgba(PAL.canopySun, 0.5), w, h);
  for (let i = 0; i < 150; i++) { // palmate leaves
    const px = R() * w, py = R() * h, r = 4 + R() * 6;
    c.fillStyle = rgba(mixHex(PAL.canopy, PAL.grassBase, R()), 0.75);
    c.beginPath();
    for (let l = 0; l < 5; l++) {
      const a = (l / 5) * Math.PI * 2 + R() * 0.3;
      c.ellipse(px + Math.cos(a) * r * 0.5, py + Math.sin(a) * r * 0.5, r * 0.45, r * 0.3, a, 0, 7);
    }
    c.fill();
  }
  for (let i = 0; i < 8; i++) { // tiny yellow blossoms (NOTES_MINE_CAMPS: #B08638)
    c.fillStyle = rgba(0xb08638, 0.9);
    c.beginPath(); c.arc(R() * w, R() * h, 1.4 + R() * 1.6, 0, 7); c.fill();
  }
  for (let i = 0; i < 26; i++) { // grape clusters peeking through — maroon ladder body #5B2E19
    const px = R() * w, py = R() * h;
    for (let b = 0; b < 5; b++) {
      c.fillStyle = rgba(R() < 0.28 ? 0x8a4a2c : R() < 0.72 ? 0x5b2e19 : 0x441e11, 0.95);
      c.beginPath(); c.arc(px + (R() - 0.5) * 7, py + b * 3 - 6, 2.6, 0, 7); c.fill();
    }
  }
  return toTex(k.canvas);
}

/** Tilled farm soil with crop rows. */
export function soilTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(503);
  c.fillStyle = css(PAL.soil); c.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) blobWrap(c, R() * w, R() * h, 8 + R() * 20, rgba(PAL.mapBrown, 0.5), w, h);
  for (let y = 0; y < h; y += 11) { // furrows
    c.fillStyle = rgba(0x2a1f0c, 0.5); c.fillRect(0, y, w, 4);
    c.fillStyle = rgba(PAL.dirt, 0.4); c.fillRect(0, y + 5, w, 3);
    for (let i = 0; i < 8; i++) { c.fillStyle = rgba(PAL.canopy, 0.55); c.beginPath(); c.arc(R() * w, y + 6 + R() * 3, 1.6 + R() * 1.6, 0, 7); c.fill(); }
  }
  return toTex(k.canvas);
}

/** Hay / straw bale texture. */
export function hayTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(601);
  c.fillStyle = css(PAL.hay); c.fillRect(0, 0, w, h);
  for (let i = 0; i < 18; i++) blobWrap(c, R() * w, R() * h, 8 + R() * 20, rgba(PAL.mapBrown, 0.3), w, h);
  for (let i = 0; i < 420; i++) stroke(c, R() * w, R() * h, 5 + R() * 16, (R() - 0.5) * 0.5, 1.2, R() < 0.5 ? rgba(0x8a6a2a, 0.45) : rgba(0xf0dfa0, 0.4));
  return toTex(k.canvas);
}

/** Disturbed-earth dig scratch decal (alpha test plane). */
export function digDecalTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(701);
  c.clearRect(0, 0, w, h);
  blobWrap(c, w / 2, h / 2, w * 0.42, rgba(PAL.soil, 0.85), w, h);
  for (let i = 0; i < 60; i++) stroke(c, R() * w, R() * h, 4 + R() * 12, R() * 3.14, 1.6, rgba(0x2a1f0c, 0.6));
  for (let i = 0; i < 30; i++) { c.fillStyle = rgba(PAL.dirt, 0.7); c.beginPath(); c.arc(R() * w, R() * h, 1 + R() * 3, 0, 7); c.fill(); }
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Seamless short-stroke: paints the stroke on the 3×3 wrapped lattice (like blobWrap). */
function strokeWrap(ctx: CanvasRenderingContext2D, x: number, y: number, len: number, ang: number, lw: number, color: string, w: number, h: number): void {
  for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) stroke(ctx, x + ox, y + oy, len, ang, lw, color);
}

/**
 * B8 (QA round 3): sunlit Classic-Elwynn AZURE river — deep channel #1f5a80/#2f6f96,
 * sunlit shallow #6fb6cf..#8fd3e8 drifting over it, warm sand shoals showing through
 * the flats. (D3's green-grey ladder read as a muddy wet-grass sheet; QA rekeyed it.)
 * Tileable: blobWrap patches, ripple rows on integer x-frequencies drawn at y±h, wrapped glints.
 */
export function waterTexture(): THREE.CanvasTexture {
  const W_DEEP = 0x1f5a80, W_MID = 0x2f6f96, W_SHAL = 0x6fb6cf, W_SUN = 0x8fd3e8, SAND = 0xc9b083;
  const k = makeCanvas(256); const { c, w, h } = k; const R = mulberry32(809);
  c.fillStyle = css(W_DEEP); c.fillRect(0, 0, w, h);
  for (let i = 0; i < 10; i++) blobWrap(c, R() * w, R() * h, 26 + R() * 50, rgba(W_MID, 0.5), w, h);                          // mid-depth body
  for (let i = 0; i < 14; i++) blobWrap(c, R() * w, R() * h, 14 + R() * 30, rgba(mixHex(W_SHAL, W_SUN, R()), 0.42), w, h);    // sunlit azure flats
  for (let i = 0; i < 5; i++) blobWrap(c, R() * w, R() * h, 12 + R() * 22, rgba(SAND, 0.16), w, h);                           // warm sand shoals
  // current ripple rows: integer sine period (seamless in x), drawn at y±h (seamless in y)
  for (let i = 0; i < 42; i++) {
    const y = R() * h, per = 1 + ((R() * 3) | 0), f = per * Math.PI * 2 / w, ph = R() * 6.28, a = 2 + R() * 4;
    c.strokeStyle = rgba(mixHex(W_SHAL, R() < 0.3 ? W_SUN : W_MID, R() * 0.7), 0.3 + R() * 0.32);
    c.lineWidth = 2.5 + R() * 5.5;
    for (const oy of [0, -h, h]) {
      c.beginPath();
      for (let px = 0; px <= w; px += 8) { const yy = y + oy + Math.sin(px * f + ph) * a; if (px === 0) c.moveTo(px, yy); else c.lineTo(px, yy); }
      c.stroke();
    }
  }
  for (let i = 0; i < 110; i++) strokeWrap(c, R() * w, R() * h, 7 + R() * 22, (R() - 0.5) * 0.3, 1.4, rgba(0xdff2fd, 0.16 + R() * 0.14), w, h); // drifting sunlit glints
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Foam / rapid strip (alpha-tested white-blue froth; dense so it never reads as giant blobs). */
export function foamTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(907);
  c.clearRect(0, 0, w, h);
  for (let i = 0; i < 60; i++) blobWrap(c, R() * w, R() * h, 6 + R() * 16, rgba(0xe8f6ff, 0.22 + R() * 0.3), w, h);           // soft aerated wash
  for (let i = 0; i < 150; i++) blobWrap(c, R() * w, R() * h, 1.5 + R() * 4.5, rgba(0xffffff, 0.3 + R() * 0.55), w, h);        // fine froth bubbles
  for (let i = 0; i < 90; i++) strokeWrap(c, R() * w, R() * h, 5 + R() * 14, R() * 3.14, 1.2 + R(), rgba(0xf4fbff, 0.3 + R() * 0.3), w, h); // current streaks (free angles, breaks tile rhythm)
  for (let i = 0; i < 10; i++) blobWrap(c, R() * w, R() * h, 4 + R() * 12, rgba(0x7fb0cc, 0.12 + R() * 0.1), w, h);            // pale-blue shadow gaps (tinted, never grey)
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Stone bridge masonry: big ashlar blocks, lighter than the abbey coursing. */
export function bridgeStoneTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(1013);
  c.fillStyle = css(PAL.stoneShadow); c.fillRect(0, 0, w, h);
  const rows = 5, rh = h / rows;
  for (let r = 0; r < rows; r++) {
    let px = (r % 2) * -18 - R() * 24;
    while (px < w) {
      const bw = 30 + R() * 30;
      c.fillStyle = css(mixHex(PAL.stoneLight, PAL.stoneMid, R()));
      c.fillRect(px + 2, r * rh + 2, bw - 4, rh - 4);
      c.fillStyle = rgba(0xffffff, 0.14); c.fillRect(px + 3, r * rh + 3, bw - 6, 3);
      c.fillStyle = rgba(0x2b3036, 0.24); c.fillRect(px + 3, r * rh + rh - 6, bw - 6, 3);
      px += bw;
    }
  }
  for (let i = 0; i < 24; i++) blobWrap(c, R() * w, R() * h, 4 + R() * 10, rgba(0x3a4048, 0.28), w, h);
  return toTex(k.canvas);
}

/**
 * D1 (DESIGN_DECISIONS): bridges are WOOD arched footbridges, timber trio
 * #A57A38 sun / #8A652D mid / #6B4A1E shade — deck planks laid across the span with
 * sawn ends, grain streaks and dark gap seams between boards.
 */
export function bridgePlankTexture(): THREE.CanvasTexture {
  const T_SUN = 0xa57a38, T_MID = 0x8a652d, T_SHADE = 0x6b4a1e;
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(1103);
  c.fillStyle = css(T_SHADE); c.fillRect(0, 0, w, h);
  const boards = 7, bh = h / boards;
  for (let b = 0; b < boards; b++) {
    const y0 = b * bh;
    const tone = R() < 0.4 ? mixHex(T_SUN, T_MID, R()) : mixHex(T_MID, T_SHADE, R() * 0.9);
    c.fillStyle = css(tone);
    c.fillRect(0, y0 + 1.5, w, bh - 3);
    // long grain streaks along the board
    for (let i = 0; i < 9; i++) {
      c.strokeStyle = rgba(mixHex(tone, R() < 0.5 ? T_SHADE : T_SUN, 0.5), 0.4);
      c.lineWidth = 1 + R() * 1.6;
      const gy = y0 + 3 + R() * (bh - 6);
      c.beginPath(); c.moveTo(0, gy);
      for (let px = 0; px <= w; px += 16) c.lineTo(px, gy + Math.sin(px * 0.05 + b * 3 + i) * 1.6);
      c.stroke();
    }
    // sunlit top bevel + dark seam under the next board
    c.fillStyle = rgba(0xd8b878, 0.22); c.fillRect(0, y0 + 2, w, 1.6);
    c.fillStyle = rgba(0x2f2109, 0.6); c.fillRect(0, y0 + bh - 1.5, w, 1.8);
    // sawn butt ends every few boards
    if (b % 2 === 0) { const ex = R() * (w - 30); c.fillStyle = rgba(0x4a3314, 0.4); c.fillRect(ex, y0 + 2, 3, bh - 4); }
  }
  for (let i = 0; i < 18; i++) blobWrap(c, R() * w, R() * h, 3 + R() * 9, rgba(0x2f2109, 0.22), w, h); // wear and damp
  for (let i = 0; i < 10; i++) blobWrap(c, R() * w, R() * h, 3 + R() * 8, rgba(0xc8a060, 0.16), w, h);  // scuffed sun
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- dedicated interior / mine tiles
// WHY THESE EXIST (V0-01 / V0-02 root cause): Kit.geoBox(w,h,d,mpt) emits UVs measured in
// WORLD METRES, which are only meaningful for a RepeatWrapping texture that holds ONE
// surface. The shared 4×4 atlas holds fourteen DIFFERENT surfaces, so metre UVs fed to it
// make one UV unit = the entire atlas: every ~mpt-metre square repaints all fourteen tiles
// as a tiny mosaic — the "atlas-UV checkerboard lottery". Cave and nave surfaces therefore
// get their own single-tile RepeatWrapping textures, exactly like the masonry already does.

/**
 * Echo Ridge cave rock (NOTES_MINE_CAMPS §1.2 "slate-blue ore seam"): measured band
 * #576B83 rim / #374658 mid / #2B3847 shade, over a near-black core (#090A0E–#2B2A12 at the
 * back of the mouth). Banded strata + pick-gouges + pale quartz/ore specks.
 */
export function caveRockTexture(): THREE.CanvasTexture {
  const RIM = 0x576b83, MID = 0x374658, SHADE = 0x2b3847, CORE = 0x1d242e;
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(1701);
  c.fillStyle = css(MID); c.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) blobWrap(c, R() * w, R() * h, 10 + R() * 26, rgba(R() < 0.5 ? RIM : SHADE, 0.5), w, h);
  for (let y = 0; y < h; y += 9 + Math.floor(R() * 10)) { // horizontal strata, thick-thin
    const t = R();
    c.fillStyle = rgba(t < 0.4 ? SHADE : t < 0.75 ? CORE : RIM, 0.34 + R() * 0.2);
    c.fillRect(0, y, w, 2.5 + R() * 4.5);
    c.fillStyle = rgba(RIM, 0.22); c.fillRect(0, y + 2.5 + R() * 4, w, 1.2); // rim-lit bed edge
  }
  for (let i = 0; i < 26; i++) { // fault cracks, jagged downward
    let px = R() * w, py = R() * h;
    c.strokeStyle = rgba(0x0b1016, 0.6); c.lineWidth = 1 + R() * 1.8;
    c.beginPath(); c.moveTo(px, py);
    for (let s = 0; s < 4; s++) { px += (R() - 0.5) * 22; py += 4 + R() * 12; c.lineTo(px, py); }
    c.stroke();
  }
  for (let i = 0; i < 90; i++) { // pick-gouge marks from the diggers
    const px = R() * w, py = R() * h, a = -0.9 + (R() - 0.5) * 0.7;
    stroke(c, px, py, 3 + R() * 6, a, 1.5, rgba(R() < 0.5 ? RIM : CORE, 0.5));
  }
  for (let i = 0; i < 34; i++) blobWrap(c, R() * w, R() * h, 1.2 + R() * 2.2, rgba(0xa8b6c8, 0.4), w, h); // quartz veins
  for (let i = 0; i < 14; i++) blobWrap(c, R() * w, R() * h, 2 + R() * 4, rgba(0x8a6a3a, 0.3), w, h);   // rust ore bleed
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Abbey nave floor (V0-02 "stone-tile floor"): worn ashlar flags with warm dust in the
 * joints, laid on a running bond. Cool enough to read as stone under the warm walls, bright
 * enough to carry D6's "warm cream in sun" mood. Flags are ~⅓ tile, so at mpt 2.4 m each
 * flag is ≈0.8 m — the canon flagstone scale.
 */
export function flagstoneTexture(): THREE.CanvasTexture {
  const SUN = 0xd8c9a6, MID = 0xbcae8e, SHADE = 0x8d8271, JOINT = 0x5b5346;
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(1801);
  c.fillStyle = css(JOINT); c.fillRect(0, 0, w, h);
  const cell = w / 3;
  for (let gy = 0; gy < 3; gy++) {
    const off = (gy % 2) * cell * 0.42;
    for (let gx = 0; gx < 4; gx++) {
      const px = gx * cell + off - cell * 0.42, py = gy * cell;
      const t = R();
      const tone = t < 0.4 ? mixHex(SUN, MID, R() * 0.8) : t < 0.82 ? mixHex(MID, SHADE, R() * 0.7) : mixHex(SHADE, JOINT, R() * 0.5);
      c.fillStyle = css(tone);
      c.fillRect(px + 2, py + 2, cell - 4, cell - 4);
      c.fillStyle = rgba(0xfff2d4, 0.18); c.fillRect(px + 3, py + 3, cell - 6, 2.4);   // worn sun arris
      c.fillStyle = rgba(0x2f2a20, 0.26); c.fillRect(px + 3, py + cell - 6, cell - 6, 2.6); // foot-worn shade
      for (let i = 0; i < 9; i++) { // scuffs + pitting
        c.fillStyle = rgba(R() < 0.5 ? SHADE : JOINT, 0.24);
        c.beginPath(); c.ellipse(px + 5 + R() * (cell - 10), py + 5 + R() * (cell - 10), 1 + R() * 3.4, 0.8 + R() * 1.8, R() * 3, 0, 7); c.fill();
      }
    }
  }
  for (let i = 0; i < 26; i++) blobWrap(c, R() * w, R() * h, 3 + R() * 9, rgba(0x8a7a58, 0.22), w, h); // tracked-in dust
  for (let i = 0; i < 60; i++) { c.fillStyle = rgba(PAL.stoneShadow, 0.3); c.beginPath(); c.arc(R() * w, R() * h, 0.8 + R() * 1.6, 0, 7); c.fill(); }
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Maroon mine/barn shingles (NOTES_MINE_CAMPS §6, measured): #77392C sun / #482B2E mid /
 * #322022 shade, bargeline a touch redder (#6B3125). Staggered rectangular courses with
 * burnt edges and lichen — deliberately NOT the abbey's terracotta half-round roof.
 */
export function shingleTexture(): THREE.CanvasTexture {
  const SUN = 0x77392c, MID = 0x482b2e, SHADE = 0x322022, TRIM = 0x6b3125;
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(1901);
  c.fillStyle = css(SHADE); c.fillRect(0, 0, w, h);
  const rows = 7, rh = h / rows, cols = 6, cw = w / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * cw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const px = col * cw + off, py = r * rh;
      const t = R();
      const tone = t < 0.34 ? mixHex(SUN, MID, R() * 0.6) : t < 0.78 ? mixHex(MID, SHADE, R() * 0.7) : mixHex(SUN, TRIM, 0.3 + R() * 0.4);
      c.fillStyle = css(tone);
      c.fillRect(px + 1.2, py + 1.2, cw - 2.4, rh - 2);
      c.fillStyle = rgba(0xf0c8a0, 0.14); c.fillRect(px + 2, py + 2, cw - 4, 1.6);     // sunlit top edge
      c.fillStyle = rgba(0x0d0806, 0.5); c.fillRect(px + 1.2, py + rh - 2.4, cw - 2.4, 1.8); // shadow under the course
      if (R() < 0.22) { // burnt / missing corner
        c.fillStyle = rgba(SHADE, 0.85);
        c.beginPath(); c.moveTo(px + cw - 2, py + 1.5); c.lineTo(px + cw - 2, py + rh * 0.6); c.lineTo(px + cw * 0.55, py + 1.5); c.closePath(); c.fill();
      }
    }
  }
  for (let i = 0; i < 20; i++) blobWrap(c, R() * w, R() * h, 3 + R() * 8, rgba(0x3f4a33, 0.24), w, h); // lichen
  for (let i = 0; i < 30; i++) blobWrap(c, R() * w, R() * h, 2 + R() * 6, rgba(0x120b09, 0.3), w, h);   // soot/rot
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Mine spoil / tailings apron (NOTES_MINE_CAMPS §6, measured): #6E7B84 sun / #50585E mid /
 * #3D4448 shade — deliberately COOLER and PALER than every dirt in the valley, which is what
 * makes the apron read as "mine" instead of "farm". Pebbly, with two cart-rut smears.
 */
export function spoilTexture(): THREE.CanvasTexture {
  const SUN = 0x6e7b84, MID = 0x50585e, SHADE = 0x3d4448;
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(2001);
  c.fillStyle = css(MID); c.fillRect(0, 0, w, h);
  for (let i = 0; i < 20; i++) blobWrap(c, R() * w, R() * h, 9 + R() * 24, rgba(R() < 0.55 ? SUN : SHADE, 0.5), w, h);
  for (let i = 0; i < 200; i++) { // crushed-rock grit
    const px = R() * w, py = R() * h, r = 0.8 + R() * 2.2;
    c.fillStyle = rgba(mixHex(SUN, SHADE, R()), 0.6);
    c.beginPath(); c.ellipse(px, py, r, r * 0.75, R() * 3, 0, 7); c.fill();
  }
  for (const ry of [h * 0.34, h * 0.66]) { // narrow-gauge cart ruts
    c.strokeStyle = rgba(SHADE, 0.55); c.lineWidth = 5 + R() * 3;
    c.beginPath(); c.moveTo(0, ry);
    for (let px = 0; px <= w; px += 14) c.lineTo(px, ry + Math.sin(px * 0.07 + ry) * 2.2);
    c.stroke();
    c.strokeStyle = rgba(SUN, 0.3); c.lineWidth = 1.6; c.stroke();
  }
  for (let i = 0; i < 10; i++) blobWrap(c, R() * w, R() * h, 4 + R() * 9, rgba(0x8d9aa3, 0.3), w, h); // pale dust pans
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** Signpost / notice board text panel. */
export function signTexture(lines: string[], arrow = false): THREE.CanvasTexture {
  const k = makeCanvas(256, 128); const { c, w, h } = k;
  paintParchment(k);
  c.fillStyle = css(PAL.mapBrown);
  c.font = 'bold 30px Georgia, serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  lines.forEach((l, i) => {
    const y = h / 2 + (i - (lines.length - 1) / 2) * 34;
    c.fillText(l, w / 2 + 2, y + 2);
    c.fillStyle = css(PAL.ivory); c.fillText(l, w / 2, y); c.fillStyle = css(PAL.mapBrown);
  });
  if (arrow) {
    c.fillStyle = css(PAL.mapBrown);
    c.beginPath(); c.moveTo(w - 34, h / 2); c.lineTo(w - 58, h / 2 - 14); c.lineTo(w - 46, h / 2); c.lineTo(w - 58, h / 2 + 14); c.closePath(); c.fill();
  }
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// ================================================================ W2 POLISH TEXTURES
// Round-1 exterior polish (docs/VISUAL_DEFECTS_ROUND0.md V1-01, V1-03, V1-05, V1-09,
// V0-04). These are NEW, W2-owned surfaces: the shared 14-tile splat atlas above is left
// byte-identical so the interior atlas-UV work (W1) cannot conflict with it.

/** Canon stone hexes (NOTES_MINE_CAMPS spoil + NOTES_ART_FLORA granite greys). */
const SPOIL_GREY = 0x6e7b84;   // measured spoil
const GRANITE_SUN = 0x928973;  // falls sheet-region rock, sunlit warm grey
const GRANITE_MID = 0x8b9298;
const GRANITE_SHADE = 0x5d666e;

/**
 * V1-01 — boulder surface for every loose rock prop. The old prop rock read jet-black
 * because a dark atlas tile was multiplied by a dark instance tint. This tile is painted
 * to a MEAN OF ~0.55 luminance (brightest sunlit caps, darkest warm-grey shade pockets,
 * never below #4a5158), so any tint multiplier stays a mid grey.
 */
export function boulderTexture(seed = 7): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(2200 + seed);
  c.fillStyle = css(mixHex(GRANITE_MID, SPOIL_GREY, 0.35)); c.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) blobWrap(c, R() * w, R() * h, 12 + R() * 26, rgba(GRANITE_SUN, 0.4), w, h);
  for (let i = 0; i < 12; i++) blobWrap(c, R() * w, R() * h, 10 + R() * 22, rgba(GRANITE_SHADE, 0.42), w, h);
  // horizontal strata: the WoW rounded-granite idiom (banded, not scribbled)
  for (let i = 0; i < 7; i++) {
    const y0 = R() * h;
    c.strokeStyle = rgba(GRANITE_SHADE, 0.3 + R() * 0.2);
    c.lineWidth = 1.2 + R() * 2.4;
    c.beginPath(); c.moveTo(0, y0);
    for (let px = 0; px <= w; px += 18) c.lineTo(px, y0 + Math.sin(px * 0.06 + i * 2.1) * 5);
    c.stroke();
    c.strokeStyle = rgba(GRANITE_SUN, 0.3); c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(0, y0 + 3);
    for (let px = 0; px <= w; px += 18) c.lineTo(px, y0 + 3 + Math.sin(px * 0.06 + i * 2.1) * 5);
    c.stroke();
  }
  for (let i = 0; i < 26; i++) blobWrap(c, R() * w, R() * h, 2 + R() * 5, rgba(0xc9d2d8, 0.34), w, h); // quartz flecks
  for (let i = 0; i < 14; i++) blobWrap(c, R() * w, R() * h, 3 + R() * 8, rgba(0x4a5158, 0.3), w, h);  // pits (mid, not black)
  // moss / lichen wash — warm-green cap on the sunlit side
  for (let i = 0; i < 6; i++) blobWrap(c, R() * w, R() * h, 8 + R() * 16, rgba(PAL.oliveDeep, 0.16), w, h);
  return toTex(k.canvas);
}

/**
 * V1-03 — paving detail multiplier, de-dotted. The shipped lattice was a regular 6×6 grid
 * of high-contrast ellipses that read as a polka-dot bathroom mat at grazing angles. This
 * version jitters the lattice hard, varies stone size/tone, draws CONNECTED mortar cracks
 * instead of dots-in-mortar, adds directional cart-wear streaks, and lowers the highlight
 * delta so the pattern survives as texture rather than as dots.
 */
export function paveDetailTexture(): THREE.CanvasTexture {
  const N = 256;
  const k = makeCanvas(N); const { c, w, h } = k; const R = mulberry32(4404);
  c.fillStyle = 'rgb(126,124,118)'; c.fillRect(0, 0, w, h);   // mean ~1.0 multiplier
  // irregular cobble field: jittered row bands, jittered x pitch, per-stone tone + size
  let y = -6;
  while (y < h + 6) {
    const rh = 13 + R() * 9;
    let x = -8 - R() * 22;
    while (x < w + 8) {
      const rw = 15 + R() * 17, rh2 = rh * (0.72 + R() * 0.3);
      const cx2 = x + rw / 2, cy2 = y + rh / 2;
      const t = R();
      const tone = t < 0.34 ? 208 : t < 0.68 ? 176 : t < 0.88 ? 148 : 226;
      c.fillStyle = `rgb(${tone},${tone - 3},${tone - 9})`;
      c.beginPath(); c.ellipse(cx2, cy2, rw / 2 - 1.6, rh2 / 2 - 1.6, (R() - 0.5) * 0.7, 0, 7); c.fill();
      // one soft sun bevel + one shallow settle shade (low contrast on purpose)
      c.fillStyle = 'rgba(255,252,240,0.13)';
      c.beginPath(); c.ellipse(cx2 - rw * 0.08, cy2 - rh2 * 0.2, rw * 0.3, rh2 * 0.14, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(70,72,76,0.16)';
      c.beginPath(); c.ellipse(cx2 + rw * 0.06, cy2 + rh2 * 0.3, rw * 0.34, rh2 * 0.13, 0, 0, 7); c.fill();
      x += rw + 1 + R() * 4;
    }
    y += rh + R() * 3;
  }
  // grit + chippings in the joints
  for (let i = 0; i < 260; i++) {
    const g = 70 + R() * 70;
    c.fillStyle = `rgba(${g | 0},${(g * 0.97) | 0},${(g * 0.88) | 0},0.42)`;
    c.beginPath(); c.arc(R() * w, R() * h, 0.8 + R() * 2.2, 0, 7); c.fill();
  }
  // directional wear: cart-wear sweeps along the crown of the road
  c.save(); c.globalAlpha = 0.5;
  for (let i = 0; i < 46; i++) stroke(c, R() * w, R() * h, 24 + R() * 60, 0.06 + (R() - 0.5) * 0.22, 2 + R() * 5, R() < 0.5 ? 'rgba(238,232,214,0.5)' : 'rgba(84,86,90,0.5)');
  c.restore();
  // large-scale grime breaks the rhythm so no two patches repeat visually
  for (let i = 0; i < 20; i++) blobWrap(c, R() * w, R() * h, 18 + R() * 40, R() < 0.5 ? 'rgba(246,240,222,0.24)' : 'rgba(66,70,66,0.22)', w, h);
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * V0-04 — barn siding: NOTES_MINE_CAMPS measured maroon #8A3324 plank wall with cream-tan
 * trim. Vertical boards, sun fade at the top, board seams, knot whorls, a course of
 * diagonal brace shadow. Flat matte red previously read as a painted box.
 */
export function barnPlankTexture(): THREE.CanvasTexture {
  const MAROON = 0x8a3324, MAROON_DK = 0x5e2016, MAROON_LT = 0xa8462f;
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(5205);
  c.fillStyle = css(MAROON); c.fillRect(0, 0, w, h);
  const boards = 9, bw = w / boards;
  for (let b = 0; b < boards; b++) {
    const x0 = b * bw;
    const tone = R() < 0.45 ? mixHex(MAROON_LT, MAROON, R()) : mixHex(MAROON, MAROON_DK, R() * 0.85);
    c.fillStyle = css(tone);
    c.fillRect(x0 + 1, 0, bw - 2, h);
    c.fillStyle = rgba(0xffd9b4, 0.13); c.fillRect(x0 + 2, 0, 1.6, h);   // sun-catching edge
    c.fillStyle = rgba(0x35120c, 0.55); c.fillRect(x0 + bw - 2.4, 0, 2.2, h); // seam shadow
    for (let i = 0; i < 7; i++) {                                        // vertical grain
      stroke(c, x0 + 3 + R() * (bw - 6), R() * h, 12 + R() * 30, Math.PI / 2, 1 + R() * 1.2, rgba(R() < 0.5 ? MAROON_DK : MAROON_LT, 0.4));
    }
    if (R() < 0.6) { const ky = R() * h; c.fillStyle = rgba(0x3a1a10, 0.5); c.beginPath(); c.ellipse(x0 + bw / 2, ky, 2.2, 3.4, 0, 0, 7); c.fill(); }
  }
  // two horizontal girts (cream trim bands the reference shows halfway up)
  for (const gy of [h * 0.34, h * 0.72]) {
    c.fillStyle = rgba(0xc9a06a, 0.5); c.fillRect(0, gy, w, 4);
    c.fillStyle = rgba(0x3a1a10, 0.35); c.fillRect(0, gy + 4, w, 2);
  }
  for (let i = 0; i < 12; i++) blobWrap(c, R() * w, R() * h, 8 + R() * 20, rgba(0xd08a5c, 0.14), w, h); // weathered sun
  return toTex(k.canvas);
}

/**
 * V1-09 — sign board that cannot clip its own text: the lettering is measured and shrunk
 * to fit inside a guaranteed margin, on a plank panel with a frame, shadowed edges and an
 * optional arrow. Replaces the old signTexture for DRESSING signs (Mats.sign untouched).
 */
export function signBoardTexture(lines: string[], arrow = false): THREE.CanvasTexture {
  const k = makeCanvas(256, 128); const { c, w, h } = k; const R = mulberry32(6406);
  // weathered plank face
  c.fillStyle = css(PAL.mapBrown); c.fillRect(0, 0, w, h);
  for (let b = 0; b < 4; b++) {
    c.fillStyle = css(mixHex(0x9a7440, 0x6d4a22, R()));
    c.fillRect(2, 3 + b * 31, w - 4, 29);
    for (let i = 0; i < 8; i++) stroke(c, 4 + R() * (w - 8), 5 + b * 31 + R() * 25, 20 + R() * 60, 0, 1.2, rgba(0x50330f, 0.35));
  }
  for (let i = 0; i < 10; i++) blobWrap(c, R() * w, R() * h, 6 + R() * 16, rgba(0xd8b878, 0.14), w, h);
  c.strokeStyle = rgba(0x3b2408, 0.85); c.lineWidth = 5; c.strokeRect(3.5, 3.5, w - 7, h - 7);
  // ---- fit the text: start at 34 px, shrink until every line clears the margin
  const insetX = arrow ? 62 : 26, insetS = 26;
  let fs = 34;
  const availW = w - insetX - insetS;
  const availH = h - 30;
  const family = 'Georgia, serif';
  const fit = () => {
    c.font = `bold ${fs}px ${family}`;
    let widest = 0;
    for (const l of lines) widest = Math.max(widest, c.measureText(l).width);
    return widest;
  };
  while (fs > 12 && (fit() > availW || lines.length * (fs * 1.28) > availH)) fs -= 1;
  c.font = `bold ${fs}px ${family}`;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const cxp = (insetS + (w - insetX)) / 2;
  lines.forEach((l, i) => {
    const y = h / 2 + (i - (lines.length - 1) / 2) * fs * 1.3;
    c.fillStyle = rgba(0x2a1a06, 0.9); c.fillText(l, cxp + 2.5, y + 2.5);
    c.fillStyle = css(PAL.ivory); c.fillText(l, cxp, y);
  });
  if (arrow) {
    const ay = h / 2, ax = w - 40;
    c.fillStyle = css(PAL.ivory);
    c.beginPath(); c.moveTo(ax + 16, ay); c.lineTo(ax - 10, ay - 17); c.lineTo(ax - 1, ay); c.lineTo(ax - 10, ay + 17); c.closePath(); c.fill();
    c.fillStyle = rgba(0x2a1a06, 0.55); c.fillRect(ax - 22, ay - 3, 22, 6);
  }
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/**
 * WATERFALL (QA round 3): layered WHITE-BLUE rushing water — wide aerated columns, streak
 * ribbons and thin threads on period-h sinusoidal paths (seamless under the vertical scroll),
 * pale-blue depth shadow between the streaks, translucent at the ribbon edges. No grey, no tan
 * (the old #AB9877 key read as a flat grey strip). variant picks a different streak layout so
 * offset ribbon layers can parallax against each other.
 */
export function fallsVeilTexture(variant = 0): THREE.CanvasTexture {
  const W_HI = 0xf4fcff, W_MID = 0xd2ecf9, W_AZ = 0x9ccfe6, W_DK = 0x6fa8c9;
  const k = makeCanvas(128, 256); const { c, w, h } = k; const R = mulberry32(7507 + variant * 977);
  c.clearRect(0, 0, w, h);
  // wide aerated columns: soft blobs stacked down the tile (blobWrap keeps the y seam closed)
  for (let i = 0; i < 9; i++) {
    const x = R() * w, r = 12 + R() * 18, col = rgba(mixHex(W_MID, W_HI, R()), 0.14 + R() * 0.12);
    for (let y = 0; y < h; y += r * 0.7) blobWrap(c, x + Math.sin((y / h) * Math.PI * 2 * (1 + (i % 2))) * 3, y, r, col, w, h);
  }
  // streak ribbons + thin threads: x(y) is exactly period-h → the scroll has no horizontal seam
  const streak = (x0: number, a1: number, a2: number, p1: number, p2: number, lw: number, col: string) => {
    for (const ox of [-w, 0, w]) {
      c.beginPath();
      for (let y = -24; y <= h + 24; y += 8) {
        const x = x0 + ox + Math.sin((y / h) * Math.PI * 2 + p1) * a1 + Math.sin((y / h) * Math.PI * 4 + p2) * a2;
        if (y === -24) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.strokeStyle = col; c.lineWidth = lw; c.stroke();
    }
  };
  for (let i = 0; i < 30; i++) streak(R() * w, 2 + R() * 4, 1 + R() * 2, R() * 6.28, R() * 6.28, 3 + R() * 8, rgba(mixHex(W_MID, W_AZ, R()), 0.2 + R() * 0.3));
  for (let i = 0; i < 26; i++) streak(R() * w, 1.5 + R() * 3, 1 + R() * 1.5, R() * 6.28, R() * 6.28, 1 + R() * 2.2, rgba(R() < 0.55 ? W_HI : W_AZ, 0.4 + R() * 0.35));
  for (let i = 0; i < 12; i++) streak(R() * w, 2 + R() * 3, 1 + R() * 2, R() * 6.28, R() * 6.28, 5 + R() * 9, rgba(W_DK, 0.1 + R() * 0.08)); // tinted depth shadow
  for (let i = 0; i < 30; i++) blobWrap(c, R() * w, R() * h, 4 + R() * 10, rgba(W_HI, 0.25 + R() * 0.3), w, h); // aeration sparkle patches
  // thin transparent gaps at the ribbon edges so the sheet segments optically (horizontal-only fade)
  const fade = c.createLinearGradient(0, 0, w, 0);
  fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.16, 'rgba(0,0,0,0)');
  fade.addColorStop(0.84, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  c.globalCompositeOperation = 'destination-out';
  c.fillStyle = fade; c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'source-over';
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------- water lane (B8 / WATERFALL)

/**
 * Fine ripple detail layer for the water shader (B8): a near-grey luminance map (mid = 1.0
 * multiplier) multiplied into the azure base at a different scroll rate/angle than the ribbon
 * texture — the two-layer drift is what makes the surface read as moving water. srgb:false:
 * it is a multiplier channel, not colour.
 */
export function rippleDetailTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(1307);
  c.fillStyle = '#808080'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {  // crosshatched wave rows: integer x-period, drawn at y±h
    const y = R() * h, per = 1 + ((R() * 2) | 0), f = per * Math.PI * 2 / w, ph = R() * 6.28, a = 1.5 + R() * 3;
    c.strokeStyle = R() < 0.5 ? rgba(0xb4b4b4, 0.25 + R() * 0.2) : rgba(0x4e4e4e, 0.18 + R() * 0.16);
    c.lineWidth = 1.5 + R() * 3;
    for (const oy of [0, -h, h]) {
      c.beginPath();
      for (let px = 0; px <= w; px += 6) { const yy = y + oy + Math.sin(px * f + ph) * a; if (px === 0) c.moveTo(px, yy); else c.lineTo(px, yy); }
      c.stroke();
    }
  }
  for (let i = 0; i < 30; i++) blobWrap(c, R() * w, R() * h, 4 + R() * 12, rgba(R() < 0.5 ? 0xa8a8a8 : 0x626262, 0.16 + R() * 0.14), w, h);
  const t = toTex(k.canvas, { srgb: false });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Sparse sun-glint specks on black (B8 specular sheen): sampled by the water shader and added
 * emissively through a view-angle fresnel mask, scrolled slowly — a sunlit sparkle path that
 * moves with time AND camera without turning the river into a mirror. srgb:false (additive mask).
 */
export function sunGlintTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(1601);
  c.fillStyle = '#000000'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    const x = R() * w, y = R() * h;
    blobWrap(c, x, y, 1.2 + R() * 2.6, rgba(0xffffff, 0.5 + R() * 0.5), w, h);
    strokeWrap(c, x, y, 3 + R() * 7, R() < 0.5 ? 0.78 : -0.78, 0.6 + R() * 1.6, rgba(0xdff2ff, 0.35 + R() * 0.35), w, h);
  }
  const t = toTex(k.canvas, { srgb: false });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Foam churn ring for the waterfall impact (WATERFALL): a dense white-blue froth annulus with
 * radial spray streaks, fading clear at the plane edges. ClampToEdge — one dedicated quad.
 */
export function foamChurnTexture(): THREE.CanvasTexture {
  const k = makeCanvas(128); const { c, w, h } = k; const R = mulberry32(1801);
  c.clearRect(0, 0, w, h);
  const cx = w / 2, cy = h / 2;
  for (let i = 0; i < 120; i++) {  // froth ring
    const a = R() * 6.28, r = (0.2 + R() * 0.28) * w;
    blob(c, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.5, 3 + R() * 7, rgba(R() < 0.75 ? 0xffffff : 0xdff0fb, 0.3 + R() * 0.45));
  }
  for (let i = 0; i < 40; i++) {  // radial spray
    const a = R() * 6.28, r0 = (0.1 + R() * 0.14) * w;
    stroke(c, cx + Math.cos(a) * r0, cy + Math.sin(a) * r0 * 0.5, 6 + R() * 14, a + (R() - 0.5) * 0.8, 1.2 + R() * 1.4, rgba(0xf4fbff, 0.3 + R() * 0.3));
  }
  for (let i = 0; i < 50; i++) {  // popping bubbles
    const a = R() * 6.28, r = R() * 0.46 * w;
    c.fillStyle = rgba(0xffffff, 0.4 + R() * 0.5);
    c.beginPath(); c.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.5, 1 + R() * 2.4, 0, 7); c.fill();
  }
  c.globalCompositeOperation = 'destination-out';  // clear edges so the ring sits ON the pool
  const g = c.createRadialGradient(cx, cy, w * 0.2, cx, cy, w * 0.5);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.globalCompositeOperation = 'source-over';
  const t = toTex(k.canvas);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}
