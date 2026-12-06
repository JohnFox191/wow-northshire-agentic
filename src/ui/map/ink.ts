/**
 * Shared painter kit for the two map surfaces: deterministic noise, parchment, the torn
 * frame, the compass rose and Classic's letterspaced small-cap ink lettering.
 * Everything is procedural canvas — the repo has a zero binary image asset policy.
 */

/** Small deterministic PRNG so a bake looks identical every session. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Classic draws place names in small caps: a full-height initial, smaller caps after it. */
function capScale(i: number): number { return i === 0 ? 1 : 0.76; }

export interface InkOpts {
  /** cap height of the leading letter, px */
  px: number;
  /** extra advance between glyphs, in em of the leading cap */
  track?: number;
  fill?: string;
  outline?: string;
  /** warm halo that lifts dark ink off a saturated map field */
  halo?: string;
  align?: 'left' | 'center' | 'right';
  alpha?: number;
  /** false keeps the caller's capitalisation (quest titles), true (default) = small caps */
  caps?: boolean;
}

const INK_FILL = '#3f2a12';
const INK_LINE = 'rgba(18,10,2,.95)';
const INK_HALO = 'rgba(255,238,196,.34)';

function letterWidths(g: CanvasRenderingContext2D, text: string, px: number, caps: boolean): number[] {
  return text.split('').map((ch, i) => {
    g.font = `${(px * (caps ? capScale(i) : 1)).toFixed(2)}px Georgia, 'Times New Roman', serif`;
    return g.measureText(ch).width;
  });
}

/** Total run width so the caller can place / declutter it without drawing first. */
export function measureInk(g: CanvasRenderingContext2D, text: string, o: InkOpts): number {
  const track = (o.track ?? 0.1) * o.px;
  const w = letterWidths(g, text, o.px, o.caps !== false).reduce((a, b) => a + b, 0);
  return w + track * Math.max(0, text.length - 1);
}

/**
 * Letterspaced small caps with a warm halo, a dark outline and warm ink fill — the Classic
 * zone-map lettering recipe. `(x,y)` is the baseline, aligned per `align`.
 */
export function paintInk(g: CanvasRenderingContext2D, text: string, x: number, y: number, o: InkOpts): void {
  const caps = o.caps !== false;
  const chars = (caps ? text.toUpperCase() : text).split('');
  const track = (o.track ?? 0.1) * o.px;
  const widths = letterWidths(g, text, o.px, caps);
  const total = widths.reduce((a, b) => a + b, 0) + track * Math.max(0, chars.length - 1);
  let cx = o.align === 'left' ? x : o.align === 'right' ? x - total : x - total / 2;
  const fill = o.fill ?? INK_FILL;
  const line = o.outline ?? INK_LINE;
  const halo = o.halo ?? INK_HALO;

  g.save();
  if (o.alpha !== undefined) g.globalAlpha = o.alpha;
  g.lineJoin = 'round';
  g.textBaseline = 'alphabetic';
  const pass = (style: string, wide: number, dy: number, paint: 'stroke' | 'fill') => {
    let x2 = cx;
    for (let i = 0; i < chars.length; i++) {
      const cap = o.px * (caps ? capScale(i) : 1);
      g.font = `${cap.toFixed(2)}px Georgia, 'Times New Roman', serif`;
      if (paint === 'stroke') {
        g.strokeStyle = style; g.lineWidth = wide;
        g.strokeText(chars[i], x2, y + dy);
      } else {
        g.fillStyle = style;
        g.fillText(chars[i], x2, y + dy);
      }
      x2 += widths[i] + track;
    }
  };
  pass(halo, Math.max(2.4, o.px * 0.42), 0, 'stroke');   // lift off the terrain
  pass(line, Math.max(1.6, o.px * 0.19), 0, 'stroke');   // legibility outline
  pass(fill, 0, 0, 'fill');                              // the ink itself
  g.restore();
}

/** Named ink recipes: map lettering vs a gold quest-title note. */
export const INK = {
  place: { fill: INK_FILL, outline: INK_LINE, halo: INK_HALO },
  title: { fill: '#ffe9a0', outline: 'rgba(22,12,2,.96)', halo: 'rgba(120,86,26,.45)' },
} as const;

export interface Box { x: number; y: number; w: number; h: number }

export function boxHit(a: Box, b: Box, pad: number): boolean {
  return a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
}

/** The warm parchment field every map is painted on, before any terrain. */
export function paintParchmentBase(g: CanvasRenderingContext2D, w: number, h: number, seed = 7): void {
  const r = rng(seed);
  const base = g.createRadialGradient(w * 0.44, h * 0.4, w * 0.06, w * 0.5, h * 0.5, w * 0.78);
  base.addColorStop(0, '#d8c9a2');
  base.addColorStop(0.55, '#c3b184');
  base.addColorStop(1, '#9d8a5e');
  g.fillStyle = base;
  g.fillRect(0, 0, w, h);
  // aged blotches: warm blooms + a few cold foxing spots
  for (let i = 0; i < 70; i++) {
    const x = r() * w, y = r() * h, rad = w * (0.02 + r() * 0.09);
    const warm = r() > 0.28;
    const rg = g.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, warm ? 'rgba(190,150,88,.16)' : 'rgba(120,110,72,.13)');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  // pressed-fibre streaks
  g.lineCap = 'round';
  for (let i = 0; i < 240; i++) {
    const x = r() * w, y = r() * h, len = w * (0.01 + r() * 0.05);
    const a = r() * Math.PI;
    g.strokeStyle = r() > 0.5 ? 'rgba(255,246,214,.10)' : 'rgba(96,74,40,.09)';
    g.lineWidth = 0.6 + r() * 1.4;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); g.stroke();
  }
}

/** Painted on top of the terrain: grain, foxing and the edge burn that ages a map. */
export function paintParchmentGrain(g: CanvasRenderingContext2D, w: number, h: number, seed = 31): void {
  const r = rng(seed);
  g.save();
  g.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 46; i++) {
    const x = r() * w, y = r() * h, rad = w * (0.03 + r() * 0.12);
    const rg = g.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, 'rgba(196,170,120,.20)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rg;
    g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  g.restore();
  g.save();
  for (let i = 0; i < 900; i++) {                       // specks
    const x = r() * w, y = r() * h;
    g.fillStyle = r() > 0.5 ? 'rgba(88,64,32,.14)' : 'rgba(255,244,214,.13)';
    g.fillRect(x, y, 1 + r() * 1.8, 1 + r() * 1.4);
  }
  g.restore();
  const burn = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.74);
  burn.addColorStop(0, 'rgba(0,0,0,0)');
  burn.addColorStop(0.62, 'rgba(74,48,16,.20)');
  burn.addColorStop(1, 'rgba(38,22,6,.60)');
  g.fillStyle = burn;
  g.fillRect(0, 0, w, h);
}

/** Ragged, darkened map edge: a rect minus a wobbly inner path, filled with burnt hide. */
export function paintTornEdge(g: CanvasRenderingContext2D, w: number, h: number, depth = 12, seed = 91): void {
  const r = rng(seed);
  const inset = depth * 0.55;
  const jag = (): number => inset + r() * depth;
  const path = new Path2D();
  const step = Math.max(14, Math.round(w / 26));
  path.moveTo(inset + jag(), inset + jag());
  for (let x = inset; x < w - inset; x += step) path.lineTo(x, inset + jag());
  for (let y = inset; y < h - inset; y += step) path.lineTo(w - inset, y + jag() - inset * 0.5);
  for (let x = w - inset; x > inset; x -= step) path.lineTo(x, h - inset - jag() + inset * 0.5);
  for (let y = h - inset; y > inset; y -= step) path.lineTo(inset, y - jag() + inset);
  path.closePath();

  g.save();
  const band = new Path2D();
  band.rect(0, 0, w, h);
  band.addPath(path);
  g.fillStyle = 'rgba(34,21,7,.93)';
  g.fill(band, 'evenodd');
  // the torn lip catches light on its inner shoulder
  g.strokeStyle = 'rgba(216,186,126,.30)';
  g.lineWidth = 2;
  g.stroke(path);
  g.strokeStyle = 'rgba(12,7,2,.75)';
  g.lineWidth = 1.2;
  g.stroke(path);
  // darkened corners: burnt, not cut
  for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]] as [number, number][]) {
    const rg = g.createRadialGradient(cx, cy, 2, cx, cy, Math.min(w, h) * 0.3);
    rg.addColorStop(0, 'rgba(20,11,3,.55)');
    rg.addColorStop(1, 'rgba(20,11,3,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, w, h);
  }
  g.restore();
}

/** Classic's corner compass: a two-tone four-point rose with the N on its north blade. */
export function paintCompass(g: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  g.save();
  g.translate(cx, cy);
  g.lineJoin = 'round';

  g.strokeStyle = 'rgba(28,17,5,.55)';
  g.lineWidth = Math.max(1.5, r * 0.09);
  g.beginPath(); g.arc(0, 0, r * 1.02, 0, Math.PI * 2); g.stroke();
  g.strokeStyle = 'rgba(226,196,124,.55)';
  g.lineWidth = Math.max(1, r * 0.05);
  g.beginPath(); g.arc(0, 0, r * 0.9, 0, Math.PI * 2); g.stroke();

  const blade = (ang: number, len: number, wide: number, lit: string, shade: string): void => {
    const cos = Math.cos(ang), sin = Math.sin(ang);
    const nx = -sin, ny = cos;
    const tipX = cos * len, tipY = sin * len;
    g.fillStyle = lit;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(tipX, tipY); g.lineTo(nx * wide, ny * wide); g.closePath(); g.fill();
    g.fillStyle = shade;
    g.beginPath();
    g.moveTo(0, 0); g.lineTo(tipX, tipY); g.lineTo(-nx * wide, -ny * wide); g.closePath(); g.fill();
  };
  for (let i = 0; i < 4; i++) {
    const ang = -Math.PI / 2 + i * Math.PI / 2;
    const north = i === 0;
    blade(ang, r * (north ? 0.92 : 0.7), r * 0.17,
      north ? '#f6efdc' : '#d9c48d', north ? '#8d7a52' : '#7d6a3f');
  }
  for (let i = 0; i < 4; i++) {                          // intercardinal ticks
    const ang = -Math.PI / 2 + Math.PI / 4 + i * Math.PI / 2;
    blade(ang, r * 0.44, r * 0.08, '#c8b179', '#6e5c34');
  }
  g.fillStyle = 'rgba(24,14,4,.9)';
  g.beginPath(); g.arc(0, 0, r * 0.13, 0, Math.PI * 2); g.fill();

  g.font = `bold ${(r * 0.62).toFixed(1)}px Georgia, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineWidth = Math.max(1.4, r * 0.1);
  g.strokeStyle = 'rgba(250,240,214,.85)';
  g.strokeText('N', 0, -r * 1.34);
  g.fillStyle = '#2c1c08';
  g.fillText('N', 0, -r * 1.34);
  g.restore();
}
